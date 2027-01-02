import { test, expect, APIRequestContext } from '@playwright/test';

const BASE_URL = 'http://localhost:3000';

async function loginApi(
  ctx: APIRequestContext,
  loginCode: string,
  password: string,
  headers?: Record<string, string>
) {
  const res = await ctx.post('/api/auth/login', {
    data: { loginCode, password },
    headers,
  });
  return res;
}

function assertNoSensitiveKeys(obj: unknown, path = 'root') {
  if (Array.isArray(obj)) {
    obj.forEach((item, i) => assertNoSensitiveKeys(item, `${path}[${i}]`));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      const lower = key.toLowerCase();
      expect(
        lower === 'password_hash' ||
          lower === 'passwordhash' ||
          lower === 'token_version' ||
          lower === 'tokenversion',
        `Sensitive field "${key}" leaked at ${path}`
      ).toBe(false);
      assertNoSensitiveKeys(value, `${path}.${key}`);
    }
  }
}

function assertNoStackLeak(text: string) {
  expect(text).not.toMatch(/at\s+\w+\s+\(.*\.ts:\d+:\d+\)/);
  expect(text).not.toMatch(/node_modules\//);
  expect(text).not.toMatch(/DATABASE_URL|JWT_SECRET|REDIS_URL/);
  expect(text).not.toMatch(/PrismaClientKnownRequestError|SELECT .* FROM/i);
}

test.describe('Defensive Security Checks', () => {
  test('S1. Baseline HTTP security headers are present on HTML and API responses', async ({
    playwright,
  }) => {
    const ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      for (const route of ['/login', '/api/health']) {
        const res = await ctx.get(route);
        expect(res.ok(), `Expected 2xx for ${route}`).toBe(true);
        const h = res.headers();
        expect(h['x-content-type-options']).toBe('nosniff');
        expect(h['x-frame-options']).toBe('DENY');
        expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
        expect(h['x-dns-prefetch-control']).toBe('off');
        expect(h['permissions-policy']).toContain('camera=()');
      }
    } finally {
      await ctx.dispose();
    }
  });

  test('S2. Session cookie flags, logout clearing, and tampered/alg:none JWT rejection', async ({
    playwright,
  }) => {
    const ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      const loginRes = await loginApi(ctx, 'GSAO01', 'Demo@1234');
      expect(loginRes.status()).toBe(200);
      const setCookie = loginRes.headers()['set-cookie'] || '';
      expect(setCookie.toLowerCase()).toContain('jschool_session=');
      expect(setCookie.toLowerCase()).toContain('httponly');
      expect(setCookie.toLowerCase()).toContain('samesite=lax');
      expect(setCookie.toLowerCase()).toContain('path=/');

      // Logout clears the session cookie
      const logoutRes = await ctx.post('/api/auth/logout');
      expect(logoutRes.status()).toBe(200);
      const clearCookie = logoutRes.headers()['set-cookie'] || '';
      expect(clearCookie.toLowerCase()).toContain('max-age=0');
      expect(clearCookie.toLowerCase()).toContain('httponly');

      // Subsequent auth check fails
      const afterLogout = await ctx.get('/api/auth/me');
      expect(afterLogout.status()).toBe(401);

      // Crafted alg:none unsigned JWT and malformed tokens must be rejected
      const noneHeader = Buffer.from(
        JSON.stringify({ alg: 'none', typ: 'JWT' })
      ).toString('base64url');
      const forgedPayload = Buffer.from(
        JSON.stringify({
          userId: '00000000-0000-0000-0000-000000000001',
          schoolId: '00000000-0000-0000-0000-000000000001',
          role: 'SUPER_ADMIN',
          loginCode: 'SYSA01',
          email: null,
          fullName: 'Forged',
          tokenVersion: 0,
        })
      ).toString('base64url');

      for (const badToken of [
        `${noneHeader}.${forgedPayload}.`,
        'not-a-jwt',
        `${noneHeader}.${forgedPayload}.fakesig`,
      ]) {
        const res = await ctx.get('/api/auth/me', {
          headers: { cookie: `jschool_session=${badToken}` },
        });
        expect(res.status()).toBe(401);
      }
    } finally {
      await ctx.dispose();
    }
  });

  test('S3. Uniform auth errors (no enumeration), bad JSON -> 400, and rate-limit 429 with Retry-After', async ({
    playwright,
  }) => {
    const ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    const fakeIp = `198.51.100.${Math.floor(10 + Math.random() * 200)}`;
    const unknownCode = `NOUSER${Date.now().toString().slice(-6)}`;
    try {
      // Malformed JSON returns 400 instead of 500
      const badJson = await ctx.post('/api/auth/login', {
        data: '{not-valid-json',
        headers: { 'content-type': 'application/json' },
      });
      expect(badJson.status()).toBe(400);
      assertNoStackLeak(await badJson.text());

      // Uniform 401 message for unknown user vs wrong password
      const rUnknown = await loginApi(ctx, unknownCode, 'WrongPass1', {
        'x-forwarded-for': fakeIp,
      });
      const rWrongPwd = await loginApi(ctx, 'GSAO01', 'WrongPass1', {
        'x-forwarded-for': fakeIp,
      });
      expect(rUnknown.status()).toBe(401);
      expect(rWrongPwd.status()).toBe(401);
      expect((await rUnknown.json()).error).toBe(
        (await rWrongPwd.json()).error
      );

      // Trip per-(IP, code) rate limit on synthetic code only (never real demo user)
      const rlIp = `198.51.100.${Math.floor(10 + Math.random() * 200)}`;
      const rlCode = `RLCHK${Date.now().toString().slice(-5)}`;
      let saw429 = false;
      for (let i = 0; i < 7; i++) {
        const res = await loginApi(ctx, rlCode, 'WrongPass1', {
          'x-forwarded-for': rlIp,
        });
        if (res.status() === 429) {
          const retryAfter = Number(res.headers()['retry-after']);
          expect(retryAfter).toBeGreaterThan(0);
          saw429 = true;
          break;
        }
      }
      expect(saw429).toBe(true);
    } finally {
      await ctx.dispose();
    }
  });

  test('S4. API responses never leak password_hash or token_version', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const studentCtx = await playwright.request.newContext({
      baseURL: BASE_URL,
    });
    try {
      expect((await loginApi(ownerCtx, 'GSAO01', 'Demo@1234')).status()).toBe(
        200
      );
      expect((await loginApi(studentCtx, 'GSAS01', '123456')).status()).toBe(
        200
      );

      const meData = await (await ownerCtx.get('/api/auth/me')).json();
      assertNoSensitiveKeys(meData, 'me');

      const staffData = await (await ownerCtx.get('/api/staff')).json();
      assertNoSensitiveKeys(staffData, 'staff');
      const firstStaffId = staffData.staff[0]?.id as string | undefined;
      if (firstStaffId) {
        const staffDetail = await (
          await ownerCtx.get(`/api/staff/${firstStaffId}`)
        ).json();
        assertNoSensitiveKeys(staffDetail, 'staffDetail');
      }

      const dirData = await (
        await ownerCtx.get('/api/clerk/directory')
      ).json();
      assertNoSensitiveKeys(dirData, 'directory');

      const studentsData = await (await ownerCtx.get('/api/students')).json();
      assertNoSensitiveKeys(studentsData, 'students');
      const firstStudentId = studentsData.students[0]?.id as string | undefined;
      if (firstStudentId) {
        const profile = await (
          await ownerCtx.get(`/api/students/${firstStudentId}/profile`)
        ).json();
        assertNoSensitiveKeys(profile, 'studentProfile');
      }

      const studentDash = await (
        await studentCtx.get('/api/student/dashboard')
      ).json();
      assertNoSensitiveKeys(studentDash, 'studentDashboard');
    } finally {
      await ownerCtx.dispose();
      await studentCtx.dispose();
    }
  });

  test('S5. Stored XSS payloads in notices are escaped and never execute', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    let createdNoticeId: string | null = null;
    try {
      expect((await loginApi(ownerCtx, 'GSAO01', 'Demo@1234')).status()).toBe(
        200
      );
      const xssTitle = `SecTest <img src=x onerror="window.__xssHit=1">`;
      const xssBody = `Check <script>window.__xssHit=2</script> payload`;
      const createRes = await ownerCtx.post('/api/notices', {
        data: {
          title: xssTitle,
          body: xssBody,
          priority: 'INFO',
          audience: 'ALL_SCHOOL',
        },
      });
      expect(createRes.status()).toBe(201);
      createdNoticeId = (await createRes.json()).notice.id as string;

      await page.goto('/login');
      await page.getByTestId('login-code-input').fill('GSAO01');
      await page.getByTestId('login-password-input').fill('Demo@1234');
      await page.getByTestId('login-submit').click();
      await page.waitForURL('**/dashboard');
      await page.goto('/notices');

      await expect(page.getByText(xssTitle)).toBeVisible();
      await expect(page.getByText(xssBody)).toBeVisible();
      const xssHit = await page.evaluate(
        () => (window as unknown as { __xssHit?: number }).__xssHit ?? 0
      );
      expect(xssHit).toBe(0);
    } finally {
      if (createdNoticeId) {
        await ownerCtx.delete(`/api/notices/${createdNoticeId}`);
      }
      await ownerCtx.dispose();
    }
  });

  test('S6. Cross-role RBAC, cross-tenant IDOR isolation, and clerk private-notice scoping', async ({
    playwright,
  }) => {
    const anonCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const owner1Ctx = await playwright.request.newContext({
      baseURL: BASE_URL,
    });
    const owner2Ctx = await playwright.request.newContext({
      baseURL: BASE_URL,
    });
    const clerkCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const teacherCtx = await playwright.request.newContext({
      baseURL: BASE_URL,
    });
    const studentCtx = await playwright.request.newContext({
      baseURL: BASE_URL,
    });
    const parentCtx = await playwright.request.newContext({
      baseURL: BASE_URL,
    });
    let privateNoticeId: string | null = null;

    try {
      expect((await loginApi(owner1Ctx, 'GSAO01', 'Demo@1234')).status()).toBe(
        200
      );
      expect((await loginApi(owner2Ctx, 'SPR02O01', 'Demo@1234')).status()).toBe(
        200
      );
      expect((await loginApi(clerkCtx, 'GSAC01', 'Demo@1234')).status()).toBe(
        200
      );
      expect((await loginApi(teacherCtx, 'GSAT01', 'Demo@1234')).status()).toBe(
        200
      );
      expect((await loginApi(studentCtx, 'GSAS01', '123456')).status()).toBe(
        200
      );
      expect((await loginApi(parentCtx, 'GSAP01', '123456')).status()).toBe(
        200
      );

      // Unauthenticated -> 401
      for (const path of [
        '/api/staff',
        '/api/students',
        '/api/clerk/directory',
        '/api/dashboard/today-summary',
        '/api/dashboard/annual-summary',
        '/api/school/settings',
        '/api/requests',
      ]) {
        expect((await anonCtx.get(path)).status(), `Anon GET ${path}`).toBe(
          401
        );
      }

      // Grab School 1 target IDs
      const s1Students = (await (await owner1Ctx.get('/api/students')).json())
        .students as Array<{ id: string }>;
      const s1StudentId = s1Students[0].id;
      const s1Staff = (await (await owner1Ctx.get('/api/staff')).json())
        .staff as Array<{ id: string; role: string }>;
      const s1TeacherId = s1Staff.find((s) => s.role === 'TEACHER')!.id;
      const s1Dir = (await (await owner1Ctx.get('/api/clerk/directory')).json())
        .accounts as Array<{ id: string }>;
      const s1ParentOrStudentId = s1Dir[0].id;

      // Privilege escalation blocked for lower roles
      expect((await studentCtx.get('/api/staff')).status()).toBe(403);
      expect((await studentCtx.get('/api/clerk/directory')).status()).toBe(403);
      expect((await parentCtx.get('/api/dashboard/today-summary')).status()).toBe(
        403
      );
      expect((await teacherCtx.get('/api/dashboard/annual-summary')).status()).toBe(
        403
      );
      expect((await clerkCtx.get('/api/staff')).status()).toBe(403);
      expect(
        (await clerkCtx.patch('/api/school/settings', { data: {} })).status()
      ).toBe(403);
      expect(
        (
          await teacherCtx.post('/api/students/import', { data: { rows: [] } })
        ).status()
      ).toBe(403);
      expect(
        (
          await teacherCtx.post(
            `/api/clerk/users/${s1ParentOrStudentId}/reset-pin`,
            { data: {} }
          )
        ).status()
      ).toBe(403);

      // Cross-tenant IDOR blocked for School 2 Owner against School 1 records
      expect(
        (await owner2Ctx.get(`/api/students/${s1StudentId}/profile`)).status()
      ).toBe(404);
      expect(
        (await owner2Ctx.get(`/api/staff/${s1TeacherId}`)).status()
      ).toBe(404);
      expect(
        (
          await owner2Ctx.post(
            `/api/clerk/users/${s1ParentOrStudentId}/reset-pin`,
            { data: { reason: 'cross-tenant probe' } }
          )
        ).status()
      ).toBe(404);

      // Regression: private SPECIFIC_STUDENT notice must NOT appear to ADMIN_CLERK in /api/dashboard
      const privRes = await owner1Ctx.post('/api/notices', {
        data: {
          title: 'Private Student Notice SecTest',
          body: 'Confidential counseling reminder',
          priority: 'INFO',
          audience: 'SPECIFIC_STUDENT',
          targetStudentId: s1StudentId,
        },
      });
      expect(privRes.status()).toBe(201);
      privateNoticeId = (await privRes.json()).notice.id as string;

      expect(
        (await owner2Ctx.delete(`/api/notices/${privateNoticeId}`)).status()
      ).toBe(404);

      const clerkDash = await (await clerkCtx.get('/api/dashboard')).json();
      const clerkTitles = (clerkDash.notices as Array<{ title: string }>).map(
        (n) => n.title
      );
      expect(clerkTitles).not.toContain('Private Student Notice SecTest');
    } finally {
      if (privateNoticeId) {
        await owner1Ctx.delete(`/api/notices/${privateNoticeId}`);
      }
      await Promise.all([
        anonCtx.dispose(),
        owner1Ctx.dispose(),
        owner2Ctx.dispose(),
        clerkCtx.dispose(),
        teacherCtx.dispose(),
        studentCtx.dispose(),
        parentCtx.dispose(),
      ]);
    }
  });

  test('S7. Legacy unauthenticated share-link endpoints remain disabled (404)', async ({
    playwright,
  }) => {
    const ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      expect((await ctx.get('/api/parent/any-legacy-token')).status()).toBe(
        404
      );
      expect((await ctx.get('/api/parent/any-legacy-token/pdf')).status()).toBe(
        404
      );
    } finally {
      await ctx.dispose();
    }
  });

  test('S8. Student import guards file type, malformed JSON, and CSV formula injection', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      expect((await loginApi(ownerCtx, 'GSAO01', 'Demo@1234')).status()).toBe(
        200
      );

      // Unsupported extension rejected with 400
      const badExtRes = await ownerCtx.post('/api/students/import', {
        multipart: {
          file: {
            name: 'payload.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('hello'),
          },
        },
      });
      expect(badExtRes.status()).toBe(400);

      // Malformed JSON rejected with 400
      const badJsonRes = await ownerCtx.post('/api/students/import', {
        data: '{bad-json',
        headers: { 'content-type': 'application/json' },
      });
      expect(badJsonRes.status()).toBe(400);
      assertNoStackLeak(await badJsonRes.text());

      // Formula injection payload in a failing row must be neutralized in errorsCsv
      const csvInjectRes = await ownerCtx.post('/api/students/import', {
        data: {
          rows: [
            {
              admissionNo: '=1+1',
              rollNo: 'not-a-number',
              studentName: '@SUM(A1:A2)',
              className: 'Class 6',
              section: 'A',
              parentName: 'Test Parent',
              parentPhone: '123',
            },
          ],
        },
      });
      expect(csvInjectRes.status()).toBe(200);
      const body = await csvInjectRes.json();
      expect(body.importedCount).toBe(0);
      expect(body.failedCount).toBe(1);
      expect(body.errorsCsv).toContain("'=1+1");
      expect(body.errorsCsv).toContain("'@SUM(A1:A2)");
    } finally {
      await ownerCtx.dispose();
    }
  });

  test('S9. Health and invalid-ID error responses do not leak stack traces or secrets', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      const health = await ownerCtx.get('/api/health');
      expect(health.status()).toBe(200);
      assertNoStackLeak(await health.text());

      expect((await loginApi(ownerCtx, 'GSAO01', 'Demo@1234')).status()).toBe(
        200
      );
      for (const path of [
        '/api/staff/not-a-uuid',
        '/api/students/not-a-uuid/profile',
      ]) {
        const res = await ownerCtx.get(path);
        expect(res.status()).toBe(400);
        assertNoStackLeak(await res.text());
      }
    } finally {
      await ownerCtx.dispose();
    }
  });

  test('S10. Write endpoints enforce Redis rate limits (429 + Retry-After) against scripted floods', async ({
    playwright,
  }) => {
    // Use School 2 Owner (SPR02O01) with empty bodies so zero DB rows are created
    // and School 1 E2E flows remain unaffected.
    const ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      expect((await loginApi(ctx, 'SPR02O01', 'Demo@1234')).status()).toBe(200);

      let importSaw429 = false;
      for (let i = 0; i < 12; i++) {
        const res = await ctx.post('/api/students/import', { data: {} });
        if (res.status() === 429) {
          expect(Number(res.headers()['retry-after'])).toBeGreaterThan(0);
          importSaw429 = true;
          break;
        }
      }
      expect(importSaw429).toBe(true);

      let staffSaw429 = false;
      for (let i = 0; i < 22; i++) {
        const res = await ctx.post('/api/staff', { data: {} });
        if (res.status() === 429) {
          expect(Number(res.headers()['retry-after'])).toBeGreaterThan(0);
          staffSaw429 = true;
          break;
        }
      }
      expect(staffSaw429).toBe(true);
    } finally {
      await ctx.dispose();
    }
  });

  test('S11. /login exposes no hardcoded passwords or demo quick-fill buttons in HTML or DOM', async ({
    page,
    playwright,
  }) => {
    const ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      const html = await (await ctx.get('/login')).text();
      expect(html).not.toContain('Demo@1234');
      expect(html).not.toContain('Demo Accounts');

      await page.goto('/login');
      await expect(page.getByTestId('login-code-input')).toBeVisible();
      const bodyText = await page.locator('body').innerText();
      expect(bodyText).not.toContain('Demo@1234');
      expect(bodyText).not.toContain('123456');
      expect(bodyText).not.toContain('Demo Accounts');
    } finally {
      await ctx.dispose();
    }
  });
});
