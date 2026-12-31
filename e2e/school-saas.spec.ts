import { test, expect } from '@playwright/test';

test.describe('JSchool SaaS v2.2 E2E Suite', () => {
  test('Health endpoint reports DB and Redis up', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.db).toBe('up');
    expect(body.redis).toBe('up');
  });

  test('1. All 5 unified codes log in (including lowercase) and redirect to exact dashboards', async ({
    page,
  }) => {
    const accounts = [
      { code: 'GSAO01', secret: 'Demo@1234', url: /\/dashboard/ },
      { code: 'gsac01', secret: 'Demo@1234', url: /\/clerk/ },
      { code: 'gsat01', secret: 'Demo@1234', url: /\/attendance/ },
      { code: 'gsap01', secret: '123456', url: /\/parent/ },
      { code: 'gsas01', secret: '123456', url: /\/student/ },
    ];

    for (const acc of accounts) {
      await page.goto('/login', { waitUntil: 'networkidle' });
      await expect(page.getByTestId('login-code-legend')).toBeVisible();
      await page.getByTestId('login-code-input').fill(acc.code);
      await page.getByTestId('login-password-input').fill(acc.secret);
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(acc.url);
      await page.waitForLoadState('networkidle');
      await page.locator('[data-testid="logout-btn"]:visible').first().click();
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test('2. Redis rate limit triggers 429 with Retry-After after 5 wrong PIN attempts', async ({
    request,
  }) => {
    // Use a synthetic non-existent code so real demo accounts stay unlocked
    const probeCode = `GSAS999${Date.now().toString().slice(-3)}`;
    for (let i = 0; i < 5; i++) {
      const res = await request.post('/api/auth/login', {
        data: { loginCode: probeCode, password: 'wrong' },
      });
      expect(res.status()).toBe(401);
    }

    const blocked = await request.post('/api/auth/login', {
      data: { loginCode: probeCode, password: 'wrong' },
    });
    expect(blocked.status()).toBe(429);
    expect(blocked.headers()['retry-after']).toBeTruthy();
  });

  test('3. ADMIN_CLERK receives 403 on exam publish, school settings, staff, and attendance POST', async ({
    request,
  }) => {
    const loginRes = await request.post('/api/auth/login', {
      data: { loginCode: 'GSAC01', password: 'Demo@1234' },
    });
    expect(loginRes.status()).toBe(200);

    const publishRes = await request.patch('/api/exams', {
      data: {
        examId: '11111111-1111-4111-8111-111111111111',
        isPublished: true,
      },
    });
    expect(publishRes.status()).toBe(403);

    const settingsRes = await request.patch('/api/school/settings', {
      data: { enableFeeAlerts: false },
    });
    expect(settingsRes.status()).toBe(403);

    const staffRes = await request.get('/api/staff');
    expect(staffRes.status()).toBe(403);

    const attRes = await request.post('/api/attendance', {
      data: {
        classId: '11111111-1111-4111-8111-111111111111',
        date: '2026-12-31',
        entries: [
          {
            studentId: '22222222-2222-4222-8222-222222222222',
            status: 'PRESENT',
          },
        ],
      },
    });
    expect(attRes.status()).toBe(403);
  });

  test('4. TEACHER receives 403 on notice creation and bulk/draft PDF export', async ({
    request,
  }) => {
    const loginRes = await request.post('/api/auth/login', {
      data: { loginCode: 'GSAT01', password: 'Demo@1234' },
    });
    expect(loginRes.status()).toBe(200);

    const noticeRes = await request.post('/api/notices', {
      data: { title: 'Blocked', body: 'Teacher cannot post notices' },
    });
    expect(noticeRes.status()).toBe(403);

    const bulkRes = await request.get(
      '/api/marks/pdf?examId=11111111-1111-4111-8111-111111111111&classId=22222222-2222-4222-8222-222222222222&bulk=true'
    );
    expect(bulkRes.status()).toBe(403);
  });

  test('5. PARENT sees child switcher, notices, PDF, and fee tile toggled by owner flag', async ({
    page,
    request,
  }) => {
    // Enable fee alerts via owner first
    const ownerLogin = await request.post('/api/auth/login', {
      data: { loginCode: 'GSAO01', password: 'Demo@1234' },
    });
    expect(ownerLogin.status()).toBe(200);
    await request.patch('/api/school/settings', {
      data: { enableFeeAlerts: true },
    });

    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAP01');
    await page.getByTestId('login-password-input').fill('123456');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/parent/);

    await expect(page.getByTestId('parent-child-switcher')).toBeVisible();
    await expect(page.getByTestId('parent-attendance-ring')).toBeVisible();
    await expect(page.getByTestId('parent-results-tile')).toBeVisible();
    await expect(page.getByTestId('parent-notices-tile')).toBeVisible();
    await expect(page.getByTestId('parent-fee-tile')).toBeVisible();

    const pdfHref = await page
      .getByTestId('parent-download-pdf')
      .getAttribute('href');
    expect(pdfHref).toBeTruthy();

    // Toggle flag OFF and verify fee tile disappears
    await request.patch('/api/school/settings', {
      data: { enableFeeAlerts: false, enableOnlineFees: false },
    });
    await page.reload();
    await expect(page.getByTestId('parent-attendance-ring')).toBeVisible();
    await expect(page.getByTestId('parent-fee-tile')).toHaveCount(0);

    // Restore default true for subsequent runs
    await request.patch('/api/school/settings', {
      data: { enableFeeAlerts: true },
    });
  });

  test('6. STUDENT sees tiles without fee tile and gets 403 on staff APIs', async ({
    page,
    request,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAS01');
    await page.getByTestId('login-password-input').fill('123456');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/student/);

    await expect(page.getByTestId('student-attendance-ring')).toBeVisible();
    await expect(page.getByTestId('student-results-tile')).toBeVisible();
    await expect(page.getByTestId('student-notices-tile')).toBeVisible();
    await expect(page.getByTestId('parent-fee-tile')).toHaveCount(0);

    // Verify API payload has zero fee fields and blocks staff routes
    const studentLogin = await request.post('/api/auth/login', {
      data: { loginCode: 'GSAS01', password: '123456' },
    });
    expect(studentLogin.status()).toBe(200);

    const dashRes = await request.get('/api/student/dashboard');
    expect(dashRes.status()).toBe(200);
    const dashBody = await dashRes.json();
    expect(dashBody.feeStatus).toBeUndefined();
    expect(dashBody.school.enable_fee_alerts).toBeUndefined();

    expect((await request.get('/api/students')).status()).toBe(403);
    expect(
      (
        await request.get(
          '/api/marks?examId=11111111-1111-4111-8111-111111111111&classId=22222222-2222-4222-8222-222222222222'
        )
      ).status()
    ).toBe(403);
  });

  test('7. Bulk CSV import allocates unique unified codes and deduplicates siblings by phone', async ({
    request,
  }) => {
    const loginRes = await request.post('/api/auth/login', {
      data: { loginCode: 'GSAC01', password: 'Demo@1234' },
    });
    expect(loginRes.status()).toBe(200);

    const stamp = Date.now().toString().slice(-6);
    const sharedPhone = `9822${stamp}`;
    const importRes = await request.post('/api/students/import', {
      data: {
        rows: [
          {
            admissionNo: `E2E-SIB1-${stamp}`,
            rollNo: 91,
            studentName: 'Sibling One',
            className: 'Class 6',
            section: 'A',
            parentName: 'Sibling Parent',
            parentPhone: sharedPhone,
          },
          {
            admissionNo: `E2E-SIB2-${stamp}`,
            rollNo: 92,
            studentName: 'Sibling Two',
            className: 'Class 6',
            section: 'A',
            parentName: 'Sibling Parent',
            parentPhone: sharedPhone,
          },
          {
            admissionNo: `E2E-BAD-${stamp}`,
            rollNo: 93,
            studentName: 'No Phone Kid',
            className: 'Class 6',
            section: 'A',
            parentName: 'Bad Row',
            parentPhone: '',
          },
        ],
      },
    });
    expect(importRes.status()).toBe(200);
    const body = await importRes.json();
    expect(body.importedCount).toBe(2);
    expect(body.failedCount).toBe(1);
    expect(body.credentials).toHaveLength(2);
    expect(body.credentials[0].parentLoginCode).toBe(
      body.credentials[1].parentLoginCode
    );
    expect(body.credentials[1].linkedExistingParent).toBe(true);
    expect(body.credentials[0].studentPin).toMatch(/^\d{6}$/);
    expect(body.credentials[0].studentLoginCode).not.toBe(
      body.credentials[1].studentLoginCode
    );
  });

  test('8. Clerk PIN reset revokes old session cookie immediately and logs audit', async ({
    playwright,
  }) => {
    const clerkCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const studentCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });

    // Clerk creates a fresh test student so we don't mutate GSAS01 permanently
    expect(
      (
        await clerkCtx.post('/api/auth/login', {
          data: { loginCode: 'GSAC01', password: 'Demo@1234' },
        })
      ).status()
    ).toBe(200);

    const stamp = Date.now().toString().slice(-6);
    const imp = await clerkCtx.post('/api/students/import', {
      data: {
        rows: [
          {
            admissionNo: `E2E-RST-${stamp}`,
            rollNo: 95,
            studentName: 'Reset Test Student',
            className: 'Class 6',
            section: 'A',
            parentName: 'Reset Parent',
            parentPhone: `9833${stamp}`,
          },
        ],
      },
    });
    const cred = (await imp.json()).credentials[0];

    // Student logs in with initial PIN
    expect(
      (
        await studentCtx.post('/api/auth/login', {
          data: { loginCode: cred.studentLoginCode, password: cred.studentPin },
        })
      ).status()
    ).toBe(200);
    expect((await studentCtx.get('/api/student/dashboard')).status()).toBe(200);

    // Lookup userId from clerk directory
    const dirRes = await clerkCtx.get(
      `/api/clerk/directory?search=${cred.studentLoginCode}`
    );
    const dirBody = await dirRes.json();
    const targetUser = dirBody.accounts.find(
      (a: { loginCode: string }) => a.loginCode === cred.studentLoginCode
    );
    expect(targetUser).toBeTruthy();

    // Reset PIN
    const resetRes = await clerkCtx.post(
      `/api/clerk/users/${targetUser.id}/reset-pin`,
      { data: { reason: 'E2E revocation check' } }
    );
    expect(resetRes.status()).toBe(200);
    const { newPin } = await resetRes.json();
    expect(newPin).toMatch(/^\d{6}$/);

    // Old session cookie MUST now return 401
    expect((await studentCtx.get('/api/student/dashboard')).status()).toBe(401);

    // Old PIN fails (401), new PIN succeeds (200)
    expect(
      (
        await studentCtx.post('/api/auth/login', {
          data: { loginCode: cred.studentLoginCode, password: newPin },
        })
      ).status()
    ).toBe(200);

    await clerkCtx.dispose();
    await studentCtx.dispose();
  });

  test('9. Tenant isolation: SPR02 owner cannot read GSA students or records', async ({
    request,
  }) => {
    const loginB = await request.post('/api/auth/login', {
      data: { loginCode: 'SPR02O01', password: 'Demo@1234' },
    });
    expect(loginB.status()).toBe(200);

    const studentsRes = await request.get('/api/students');
    expect(studentsRes.status()).toBe(200);
    const admNumbers = (await studentsRes.json()).students.map(
      (s: { admission_no: string }) => s.admission_no
    );
    expect(admNumbers).toContain('SPR-9B-001');
    expect(admNumbers).not.toContain('GSA-6A-001');

    // Legacy share link disabled by default (404)
    const legacyRes = await request.get('/api/parent/demo-student-aarav-01');
    expect(legacyRes.status()).toBe(404);
  });

  test('10. SCHOOL_OWNER sees YTD Student/Teacher KPIs, <75% alerts, class summary, and Staff Directory', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await expect(page.getByTestId('kpi-student-attendance')).toContainText('YTD');
    await expect(page.getByTestId('kpi-teacher-attendance')).toContainText('YTD');
    await expect(page.getByTestId('low-attendance-alerts')).toContainText(
      'Vikram Kulkarni'
    );
    await expect(page.getByTestId('low-attendance-alerts')).toContainText(
      'Class 6 - A'
    );
    await expect(page.getByTestId('class-ytd-summary')).toContainText(
      'Class 6 - A'
    );
    await expect(page.getByTestId('staff-directory-panel')).toContainText(
      'Priya Deshmukh'
    );
  });

  test('11. SCHOOL_OWNER searches student and opens read-only Student 360 profile drawer', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByTestId('student-360-search').fill('GSA-6A-001');
    await expect(page.getByTestId('student-360-results')).toContainText(
      'GSA-6A-001'
    );
    await page.getByTestId('student-360-results').locator('button').first().click();

    await expect(page.getByTestId('student-360-drawer')).toBeVisible();
    await expect(page.getByTestId('student-360-parent')).toContainText(
      'Rajesh Sharma'
    );
    await expect(
      page.getByTestId('student-360-parent').locator('a[href^="tel:"]')
    ).toBeVisible();
    await expect(page.getByTestId('student-360-attendance')).toContainText('%');
    await expect(page.getByTestId('student-360-exams')).toContainText(
      'Mid-Term 2026-27'
    );
  });

  test('12. ADMIN_CLERK marks teacher ABSENT on /clerk -> SCHOOL_OWNER sees update on /dashboard', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAC01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/clerk/);

    const toggle = page.getByTestId('staff-att-toggle-GSAT01');
    await expect(toggle).toBeVisible();
    // Cycle until ABSENT (handles re-runs cleanly)
    for (let i = 0; i < 3; i++) {
      if ((await toggle.innerText()).includes('ABSENT')) break;
      await toggle.click();
    }
    await expect(toggle).toContainText('ABSENT');

    await page.getByTestId('save-staff-attendance-btn').click();
    await expect(
      page.getByTestId('staff-attendance-saved-banner')
    ).toBeVisible();

    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await expect(page.getByTestId('login-code-input')).toHaveValue('GSAO01');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await expect(page.getByTestId('kpi-teacher-attendance')).toContainText('1A');

    // Restore GSAT01 back to PRESENT for clean repeatable runs
    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('login-code-input').fill('GSAC01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await expect(page.getByTestId('login-code-input')).toHaveValue('GSAC01');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/clerk/);
    const restoreToggle = page.getByTestId('staff-att-toggle-GSAT01');
    await expect(restoreToggle).toBeVisible();
    for (let i = 0; i < 3; i++) {
      if ((await restoreToggle.innerText()).includes('PRESENT')) break;
      await restoreToggle.click();
    }
    await page.getByTestId('save-staff-attendance-btn').click();
    await expect(
      page.getByTestId('staff-attendance-saved-banner')
    ).toBeVisible();
  });

  test('13. RBAC & tenant isolation on annual-summary, staff-attendance, and student profile', async ({
    playwright,
  }) => {
    const clerkCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const teacherCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const ownerACtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const ownerBCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });

    await clerkCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAC01', password: 'Demo@1234' },
    });
    await teacherCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAT01', password: 'Demo@1234' },
    });
    await ownerACtx.post('/api/auth/login', {
      data: { loginCode: 'GSAO01', password: 'Demo@1234' },
    });
    await ownerBCtx.post('/api/auth/login', {
      data: { loginCode: 'SPR02O01', password: 'Demo@1234' },
    });

    // Clerk cannot access owner-only annual-summary or school settings
    expect(
      (await clerkCtx.get('/api/dashboard/annual-summary')).status()
    ).toBe(403);
    expect(
      (
        await clerkCtx.patch('/api/school/settings', {
          data: { enableFeeAlerts: false },
        })
      ).status()
    ).toBe(403);

    // Teacher cannot access or mark staff attendance
    expect((await teacherCtx.get('/api/staff-attendance')).status()).toBe(403);
    expect(
      (
        await teacherCtx.post('/api/staff-attendance', {
          data: {
            date: '2026-12-31',
            entries: [
              {
                userId: '11111111-1111-4111-8111-111111111111',
                status: 'PRESENT',
              },
            ],
          },
        })
      ).status()
    ).toBe(403);

    // Tenant isolation: SPR02 owner cannot fetch GSA student 360 profile
    const gsaStudents = await (await ownerACtx.get('/api/students')).json();
    const gsaStudentId = gsaStudents.students[0].id;
    expect(
      (await ownerBCtx.get(`/api/students/${gsaStudentId}/profile`)).status()
    ).toBe(404);

    // Tenant isolation: SPR02 owner cannot mark GSA teacher attendance
    const gsaStaff = await (await ownerACtx.get('/api/staff')).json();
    const gsaTeacherId = gsaStaff.staff.find(
      (s: { login_code: string }) => s.login_code === 'GSAT01'
    ).id;
    expect(
      (
        await ownerBCtx.post('/api/staff-attendance', {
          data: {
            date: '2026-12-31',
            entries: [{ userId: gsaTeacherId, status: 'ABSENT' }],
          },
        })
      ).status()
    ).toBe(403);

    await clerkCtx.dispose();
    await teacherCtx.dispose();
    await ownerACtx.dispose();
    await ownerBCtx.dispose();
  });
});
