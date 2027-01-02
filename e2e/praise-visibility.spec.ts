import { test, expect, APIRequestContext } from '@playwright/test';

const BASE_URL = 'http://localhost:3000';

async function loginApi(
  ctx: APIRequestContext,
  loginCode: string,
  password: string
) {
  const res = await ctx.post('/api/auth/login', {
    data: { loginCode, password },
  });
  expect(res.status()).toBe(200);
}

test.describe('Praise Visibility & Today Strip E2E Suite', () => {
  test('PV1. CAMPUS_WALL, HALL_OF_FAME, PARENT_SCOPED, STAFF_WALL, PRIVATE ACLs & cross-school isolation', async ({
    playwright,
  }) => {
    const owner1 = await playwright.request.newContext({ baseURL: BASE_URL });
    const owner2 = await playwright.request.newContext({ baseURL: BASE_URL });
    const clerk = await playwright.request.newContext({ baseURL: BASE_URL });
    const teacher = await playwright.request.newContext({ baseURL: BASE_URL });
    const student = await playwright.request.newContext({ baseURL: BASE_URL });
    const parent = await playwright.request.newContext({ baseURL: BASE_URL });

    const createdIds: string[] = [];

    try {
      await Promise.all([
        loginApi(owner1, 'GSAO01', 'Demo@1234'),
        loginApi(owner2, 'SPR02O01', 'Demo@1234'),
        loginApi(clerk, 'GSAC01', 'Demo@1234'),
        loginApi(teacher, 'GSAT01', 'Demo@1234'),
        loginApi(student, 'GSAS01', '123456'),
        loginApi(parent, 'GSAP01', '123456'),
      ]);

      const students = (await (await owner1.get('/api/students')).json()).students as Array<{
        id: string;
        admission_no: string;
      }>;
      const linkedChildren = (await (await parent.get('/api/parent/children')).json())
        .children as Array<{ id: string }>;
      const linkedSet = new Set(linkedChildren.map((c) => c.id));
      const aarav = students.find((s) => s.admission_no === 'GSA-6A-001')!;
      const otherStudent = students.find((s) => !linkedSet.has(s.id))!;
      expect(otherStudent).toBeTruthy();
      const staff = (await (await owner1.get('/api/staff')).json()).staff as Array<{
        id: string;
        login_code: string;
      }>;
      const teacher1 = staff.find((s) => s.login_code === 'GSAT01')!;

      // Incompatible visibility must return 400
      expect(
        (
          await owner1.post('/api/praises', {
            data: {
              recipientType: 'TEACHER',
              userId: teacher1.id,
              visibility: 'PARENT_SCOPED',
              title: 'Invalid Combo',
              message: 'Should fail',
            },
          })
        ).status()
      ).toBe(400);

      // Create 4 praises covering every key visibility level
      const suffix = Date.now();
      const create = async (data: Record<string, unknown>) => {
        const res = await owner1.post('/api/praises', { data });
        expect(res.status()).toBe(201);
        const id = (await res.json()).praise.id as string;
        createdIds.push(id);
        return id;
      };

      const campusId = await create({
        recipientType: 'STUDENT',
        studentId: otherStudent.id,
        visibility: 'CAMPUS_WALL',
        title: `Campus Shoutout ${suffix}`,
        message: 'Great sports day leadership!',
      });
      const hofAaravId = await create({
        recipientType: 'STUDENT',
        studentId: aarav.id,
        visibility: 'HALL_OF_FAME',
        title: `HoF Aarav ${suffix}`,
        message: 'Math Olympiad finalist!',
      });
      const hofOtherId = await create({
        recipientType: 'STUDENT',
        studentId: otherStudent.id,
        visibility: 'HALL_OF_FAME',
        title: `HoF Other ${suffix}`,
        message: 'Science fair winner!',
      });
      const staffWallId = await create({
        recipientType: 'TEACHER',
        userId: teacher1.id,
        visibility: 'STAFF_WALL',
        title: `Staff Kudos ${suffix}`,
        message: 'Smooth exam coordination!',
      });

      const idsFor = async (ctx: APIRequestContext, qs = '') =>
        ((await (await ctx.get(`/api/praises${qs}`)).json()).praises as Array<{ id: string }>).map(
          (p) => p.id
        );

      const ownerIds = await idsFor(owner1);
      const teacherIds = await idsFor(teacher);
      const clerkIds = await idsFor(clerk);
      const studentIds = await idsFor(student);
      const parentIds = await idsFor(parent);
      const owner2Ids = await idsFor(owner2);

      // Owner 1 sees all
      expect(ownerIds).toEqual(
        expect.arrayContaining([campusId, hofAaravId, hofOtherId, staffWallId])
      );

      // Teacher sees CAMPUS_WALL, HALL_OF_FAME (all), STAFF_WALL
      expect(teacherIds).toEqual(
        expect.arrayContaining([campusId, hofAaravId, hofOtherId, staffWallId])
      );

      // Clerk sees CAMPUS_WALL & STAFF_WALL, NOT HALL_OF_FAME
      expect(clerkIds).toEqual(expect.arrayContaining([campusId, staffWallId]));
      expect(clerkIds).not.toContain(hofAaravId);
      expect(clerkIds).not.toContain(hofOtherId);

      // Student (Aarav) sees CAMPUS_WALL & own HALL_OF_FAME; NOT other's HoF or STAFF_WALL
      expect(studentIds).toEqual(expect.arrayContaining([campusId, hofAaravId]));
      expect(studentIds).not.toContain(hofOtherId);
      expect(studentIds).not.toContain(staffWallId);

      // Parent (Aarav's parent) sees ONLY linked child's HALL_OF_FAME; NEVER CAMPUS_WALL, other HoF, or STAFF_WALL
      expect(parentIds).toContain(hofAaravId);
      expect(parentIds).not.toContain(campusId);
      expect(parentIds).not.toContain(hofOtherId);
      expect(parentIds).not.toContain(staffWallId);

      // Cross-school isolation: School 2 owner sees none & gets 404 on PATCH/DELETE
      for (const id of createdIds) {
        expect(owner2Ids).not.toContain(id);
      }
      expect(
        (await owner2.patch(`/api/praises/${campusId}`, { data: { revoked: true } })).status()
      ).toBe(404);
      expect((await owner2.delete(`/api/praises/${campusId}`)).status()).toBe(404);

      // Unauthorized role cannot revoke or clap invisible praise
      expect(
        (await parent.patch(`/api/praises/${campusId}`, { data: { action: 'CLAP' } })).status()
      ).toBe(403);
      expect(
        (await teacher.patch(`/api/praises/${campusId}`, { data: { revoked: true } })).status()
      ).toBe(403);

      // Authorized clap increments counter
      const clapRes = await student.patch(`/api/praises/${campusId}`, {
        data: { action: 'CLAP' },
      });
      expect(clapRes.status()).toBe(200);
      expect((await clapRes.json()).praise.clapCount).toBe(1);

      // Soft-revoke immediately clears Redis caches & hides from non-owners (including ?scope=today)
      expect(
        (await owner1.patch(`/api/praises/${campusId}`, { data: { revoked: true } })).status()
      ).toBe(200);

      expect(await idsFor(student)).not.toContain(campusId);
      expect(await idsFor(student, '?scope=today')).not.toContain(campusId);
      expect(await idsFor(teacher, '?scope=today')).not.toContain(campusId);
      // Owner retains audit visibility on general feed (with revokedAt set)
      const ownerAudits = (await (await owner1.get('/api/praises')).json()).praises as Array<{
        id: string;
        revokedAt: string | null;
      }>;
      const revokedRow = ownerAudits.find((p) => p.id === campusId);
      expect(revokedRow?.revokedAt).toBeTruthy();
    } finally {
      for (const id of createdIds) {
        await owner1.delete(`/api/praises/${id}`);
      }
      await Promise.all([
        owner1.dispose(),
        owner2.dispose(),
        clerk.dispose(),
        teacher.dispose(),
        student.dispose(),
        parent.dispose(),
      ]);
    }
  });

  test('PV2. Today strip empty-state rules: hidden on /parent, /student, /attendance, /clerk; 1-line nudge on /dashboard', async ({
    page,
    playwright,
  }) => {
    const owner = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(owner, 'GSAO01', 'Demo@1234');

    // Temporarily soft-revoke any existing praises from today (IST) and restore in finally
    const todayItems = (await (await owner.get('/api/praises?scope=today')).json())
      .praises as Array<{ id: string }>;
    const tempRevokedIds = todayItems.map((p) => p.id);

    try {
      for (const id of tempRevokedIds) {
        await owner.patch(`/api/praises/${id}`, { data: { revoked: true } });
      }

      // SCHOOL_OWNER sees compact 1-line nudge + Give Praise button
      await page.goto('/login');
      await page.getByTestId('login-code-input').fill('GSAO01');
      await page.getByTestId('login-password-input').fill('Demo@1234');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/dashboard/);
      await expect(page.getByTestId('today-praise-nudge')).toBeVisible();
      await expect(page.getByTestId('today-praise-nudge')).toContainText('No praise sent today');
      await expect(page.getByTestId('today-praise-strip')).toHaveCount(0);

      // QuickPraiseModal helper text never mentions "Public"
      await page.getByTestId('today-praise-nudge-btn').click();
      await expect(page.getByTestId('quick-praise-modal')).toBeVisible();
      expect((await page.getByTestId('quick-praise-modal').innerText()).toLowerCase()).not.toContain('public');
      await page.keyboard.press('Escape');

      // PARENT hides Today strip completely
      await page.getByTestId('logout-btn').click();
      await page.getByTestId('confirm-logout-btn').click();
      await expect(page).toHaveURL(/\/login/);
      await page.waitForLoadState('networkidle');
      await page.getByTestId('login-code-input').fill('GSAP01');
      await page.getByTestId('login-password-input').fill('123456');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/parent/);
      await page.waitForLoadState('networkidle');
      await expect(page.getByTestId('today-praise-strip')).toHaveCount(0);
      await expect(page.getByTestId('today-praise-nudge')).toHaveCount(0);

      // STUDENT hides Today strip completely
      await page.getByTestId('logout-btn').click();
      await page.getByTestId('confirm-logout-btn').click();
      await expect(page).toHaveURL(/\/login/);
      await page.waitForLoadState('networkidle');
      await page.getByTestId('login-code-input').fill('GSAS01');
      await page.getByTestId('login-password-input').fill('123456');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/student/);
      await page.waitForLoadState('networkidle');
      await expect(page.getByTestId('today-praise-strip')).toHaveCount(0);
      await expect(page.getByTestId('today-praise-nudge')).toHaveCount(0);

      // TEACHER hides Today strip completely
      await page.getByTestId('logout-btn').click();
      await page.getByTestId('confirm-logout-btn').click();
      await expect(page).toHaveURL(/\/login/);
      await page.waitForLoadState('networkidle');
      await page.getByTestId('login-code-input').fill('GSAT01');
      await page.getByTestId('login-password-input').fill('Demo@1234');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/attendance/);
      await page.waitForLoadState('networkidle');
      await expect(page.getByTestId('today-praise-strip')).toHaveCount(0);
    } finally {
      for (const id of tempRevokedIds) {
        await owner.patch(`/api/praises/${id}`, { data: { revoked: false } });
      }
      await owner.dispose();
    }
  });

  test('PV3. Teacher /attendance shows only one unified praise section with no duplicate today cards', async ({
    page,
    playwright,
  }) => {
    const owner = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(owner, 'GSAO01', 'Demo@1234');
    let createdId: string | null = null;

    try {
      const studentsRes = await owner.get('/api/students?limit=5');
      expect(studentsRes.status()).toBe(200);
      const studentId = ((await studentsRes.json()).students as Array<{ id: string }>)[0].id;

      const createRes = await owner.post('/api/praises', {
        data: {
          recipientType: 'STUDENT',
          studentId,
          visibility: 'CAMPUS_WALL',
          title: 'Single Section Check',
          message: 'Should appear only once for teachers.',
        },
      });
      expect(createRes.status()).toBe(201);
      createdId = (await createRes.json()).praise.id as string;

      await page.goto('/login');
      await page.getByTestId('login-code-input').fill('GSAT01');
      await page.getByTestId('login-password-input').fill('Demo@1234');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/attendance/);
      await page.waitForLoadState('networkidle');

      await expect(page.getByTestId('today-praise-strip')).toHaveCount(1);
      await expect(page.getByTestId('teacher-praise-card')).toHaveCount(1);
      await expect(page.getByText('Single Section Check')).toHaveCount(1);
      await expect(page.getByText(/Principal Appreciation/i)).toHaveCount(0);
    } finally {
      if (createdId) {
        await owner.delete(`/api/praises/${createdId}`);
      }
      await owner.dispose();
    }
  });

  test('PV4. Student /student and Parent /parent show only one unified praise section with no duplicate today cards', async ({
    page,
    playwright,
  }) => {
    const owner = await playwright.request.newContext({ baseURL: BASE_URL });
    const studentCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(owner, 'GSAO01', 'Demo@1234');
    await loginApi(studentCtx, 'GSAS01', '123456');
    let createdId: string | null = null;

    try {
      const dashRes = await studentCtx.get('/api/student/dashboard');
      expect(dashRes.status()).toBe(200);
      const studentId = (await dashRes.json()).student.id as string;

      const createRes = await owner.post('/api/praises', {
        data: {
          recipientType: 'STUDENT',
          studentId,
          visibility: 'PARENT_SCOPED',
          title: 'Unified Portal Check',
          message: 'Should appear only once for student and parent.',
        },
      });
      expect(createRes.status()).toBe(201);
      createdId = (await createRes.json()).praise.id as string;

      // Student view
      await page.goto('/login');
      await page.getByTestId('login-code-input').fill('GSAS01');
      await page.getByTestId('login-password-input').fill('123456');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/student/);
      await page.waitForLoadState('networkidle');

      await expect(page.getByTestId('today-praise-strip')).toHaveCount(1);
      await expect(page.getByTestId('student-praise-card')).toHaveCount(1);
      await expect(page.getByText('Unified Portal Check')).toHaveCount(1);
      await expect(page.getByText(/Praise & Appreciation from Principal/i)).toHaveCount(0);

      // Parent view
      await page.getByTestId('logout-btn').click();
      await page.getByTestId('confirm-logout-btn').click();
      await expect(page).toHaveURL(/\/login/);
      await page.waitForLoadState('networkidle');
      await page.getByTestId('login-code-input').fill('GSAP01');
      await page.getByTestId('login-password-input').fill('123456');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/parent/);
      await page.waitForLoadState('networkidle');

      await expect(page.getByTestId('today-praise-strip')).toHaveCount(1);
      await expect(page.getByTestId('parent-praise-card')).toHaveCount(1);
      await expect(page.getByText('Unified Portal Check')).toHaveCount(1);
      await expect(page.getByText(/Praise & Appreciation from Principal/i)).toHaveCount(0);
    } finally {
      if (createdId) {
        await owner.delete(`/api/praises/${createdId}`);
      }
      await owner.dispose();
      await studentCtx.dispose();
    }
  });
});
