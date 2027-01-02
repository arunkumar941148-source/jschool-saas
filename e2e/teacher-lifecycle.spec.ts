import { test, expect, type APIRequestContext } from '@playwright/test';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000';

async function loginApi(ctx: APIRequestContext, loginCode: string, password: string) {
  const res = await ctx.post('/api/auth/login', {
    data: { loginCode, password },
  });
  expect(res.status()).toBe(200);
}

test.describe('Teacher Lifecycle & Assignment Spec (T1–T7)', () => {
  test('T1. 1-Class-Teacher enforcement returns 409 conflict without forceReassign', async ({
    playwright,
  }) => {
    const clerkCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(clerkCtx, 'GSAC01', 'Demo@1234');

    const data = await (await clerkCtx.get('/api/clerk/class-assignments')).json();
    const class7A = data.classes.find(
      (c: { className: string; section: string }) =>
        c.className === 'Class 7' && c.section === 'A'
    );
    const class8A = data.classes.find(
      (c: { className: string; section: string }) =>
        c.className === 'Class 8' && c.section === 'A'
    );
    const gsat02 = data.teachers.find(
      (t: { loginCode: string }) => t.loginCode === 'GSAT02'
    );

    expect(class7A).toBeTruthy();
    expect(class8A).toBeTruthy();
    expect(gsat02).toBeTruthy();

    // GSAT02 already owns Class 7-A -> assigning permanently to 8-A triggers 409
    const conflict = await clerkCtx.post('/api/clerk/class-assignments/permanent', {
      data: {
        classId: class8A.classId,
        teacherId: gsat02.id,
        forceReassign: false,
      },
    });
    expect(conflict.status()).toBe(409);
    const conflictBody = await conflict.json();
    expect(conflictBody.code).toBe('TEACHER_ALREADY_OWNS_CLASS');

    await clerkCtx.dispose();
  });

  test('T2. Multi-subject support maps GSAT01 to Mathematics across 6-A, 7-A, and 8-A', async ({
    playwright,
  }) => {
    const t1Ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(t1Ctx, 'GSAT01', 'Demo@1234');

    const dash = await (await t1Ctx.get('/api/teacher/dashboard')).json();
    const mathMappings = (dash.mappedSubjects as Array<{
      className: string;
      section: string;
      subjectName: string;
    }>).filter((m) => m.subjectName === 'Mathematics');

    expect(mathMappings.length).toBeGreaterThanOrEqual(3);
    expect(mathMappings.some((m) => m.className === 'Class 6' && m.section === 'A')).toBe(true);
    expect(mathMappings.some((m) => m.className === 'Class 7' && m.section === 'A')).toBe(true);
    expect(mathMappings.some((m) => m.className === 'Class 8' && m.section === 'A')).toBe(true);

    await t1Ctx.dispose();
  });

  test('T3. Marks boundary: Class Teacher of 7-A (GSAT02) edits Science (7-A) but gets 403 on Math (7-A)', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const t2Ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');
    await loginApi(t2Ctx, 'GSAT02', 'Demo@1234');

    const classes = (await (await ownerCtx.get('/api/classes')).json()).classes as Array<{
      id: string;
      name: string;
      section: string;
      subjects: Array<{ id: string; name: string; max_marks: number }>;
    }>;
    const exams = (await (await ownerCtx.get('/api/exams')).json()).exams as Array<{
      id: string;
    }>;
    const class7A = classes.find((c) => c.name === 'Class 7' && c.section === 'A')!;
    const science = class7A.subjects.find((s) => s.name === 'Science')!;
    const math = class7A.subjects.find((s) => s.name === 'Mathematics')!;
    const exam = exams[0];

    const students = (
      await (await ownerCtx.get(`/api/students?classId=${class7A.id}`)).json()
    ).students as Array<{ id: string }>;
    const st = students[0];

    // Allowed: Science is mapped to GSAT02
    const okRes = await t2Ctx.patch('/api/marks', {
      data: {
        examId: exam.id,
        classId: class7A.id,
        entries: [{ studentId: st.id, subjectId: science.id, marksObtained: 84, maxMarks: science.max_marks }],
      },
    });
    expect(okRes.status()).toBe(200);

    // Forbidden: Math in 7-A belongs to GSAT01, NOT GSAT02 (even though GSAT02 is Class Teacher of 7-A)
    const deniedRes = await t2Ctx.patch('/api/marks', {
      data: {
        examId: exam.id,
        classId: class7A.id,
        entries: [{ studentId: st.id, subjectId: math.id, marksObtained: 90, maxMarks: math.max_marks }],
      },
    });
    expect(deniedRes.status()).toBe(403);

    await ownerCtx.dispose();
    await t2Ctx.dispose();
  });

  test('T4. Consolidated marksheet: active Class Teacher gets 200, Subject-only teacher gets 403', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const t2Ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    const t4Ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');
    await loginApi(t2Ctx, 'GSAT02', 'Demo@1234');
    await loginApi(t4Ctx, 'GSAT04', 'Demo@1234');

    const classes = (await (await ownerCtx.get('/api/classes')).json()).classes as Array<{
      id: string;
      name: string;
      section: string;
    }>;
    const exams = (await (await ownerCtx.get('/api/exams')).json()).exams as Array<{
      id: string;
    }>;
    const class7A = classes.find((c) => c.name === 'Class 7' && c.section === 'A')!;
    const exam = exams[0];

    const ctRes = await t2Ctx.get(`/api/marks/consolidated?classId=${class7A.id}&examId=${exam.id}`);
    expect(ctRes.status()).toBe(200);

    const subOnlyRes = await t4Ctx.get(`/api/marks/consolidated?classId=${class7A.id}&examId=${exam.id}`);
    expect(subOnlyRes.status()).toBe(403);

    await ownerCtx.dispose();
    await t2Ctx.dispose();
    await t4Ctx.dispose();
  });

  test('T5 & T6. Orphan class strip on /clerk, acting cover lifecycle, and reinstatement auto-revert', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const clerkCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const t4Ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');
    await loginApi(clerkCtx, 'GSAC01', 'Demo@1234');
    await loginApi(t4Ctx, 'GSAT04', 'Demo@1234');

    const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const tomorrowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000 + 86400000)
      .toISOString()
      .slice(0, 10);

    const assignData = await (await clerkCtx.get('/api/clerk/class-assignments')).json();
    const class7A = assignData.classes.find(
      (c: { className: string; section: string }) =>
        c.className === 'Class 7' && c.section === 'A'
    );
    const gsat02 = assignData.teachers.find((t: { loginCode: string }) => t.loginCode === 'GSAT02');
    const gsat04 = assignData.teachers.find((t: { loginCode: string }) => t.loginCode === 'GSAT04');

    // Suspend GSAT02 today-tomorrow -> Class 7-A becomes orphan
    await ownerCtx.patch(`/api/staff/${gsat02.id}/discipline`, {
      data: {
        mode: 'SUSPEND',
        from: todayIst,
        to: tomorrowIst,
        reason: 'E2E acting cover test',
      },
    });

    try {
      // T6: Clerk sees orphan alert strip in UI and retains fallback marking permission
      await page.goto('/login');
      await page.getByTestId('login-code-input').fill('GSAC01');
      await page.getByTestId('login-password-input').fill('Demo@1234');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/clerk/);
      await expect(page.getByTestId('orphan-class-alert-strip')).toBeVisible();
      await expect(page.getByTestId('orphan-class-alert-strip')).toContainText('Class 7 - A');

      // T5: Assign GSAT04 as acting cover for todayIst..todayIst
      const actingRes = await clerkCtx.post('/api/clerk/class-assignments/acting', {
        data: {
          classId: class7A.classId,
          teacherId: gsat04.id,
          fromDate: todayIst,
          toDate: todayIst,
          replaceExisting: true,
        },
      });
      expect(actingRes.status()).toBe(200);

      // Inside cover date -> GSAT04 CAN view attendance with isActing=true
      const during = await t4Ctx.get(`/api/attendance?classId=${class7A.classId}&date=${todayIst}`);
      expect(during.status()).toBe(200);
      const duringBody = await during.json();
      expect(duringBody.isActing).toBe(true);

      // After cover toDate expires -> GSAT04 loses access automatically (403)
      const after = await t4Ctx.get(`/api/attendance?classId=${class7A.classId}&date=${tomorrowIst}`);
      expect(after.status()).toBe(403);
    } finally {
      // Reinstate GSAT02 -> acting cover is automatically deactivated
      await ownerCtx.patch(`/api/staff/${gsat02.id}/discipline`, {
        data: { mode: 'REINSTATE' },
      });
    }

    // Confirm GSAT04 lost access on todayIst immediately after reinstatement
    const afterReinstate = await t4Ctx.get(`/api/attendance?classId=${class7A.classId}&date=${todayIst}`);
    expect(afterReinstate.status()).toBe(403);

    await ownerCtx.dispose();
    await clerkCtx.dispose();
    await t4Ctx.dispose();
  });

  test('T7. Tenant isolation: School A clerk cannot assign or reference School B resources', async ({
    playwright,
  }) => {
    const clerkACtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const ownerBCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(clerkACtx, 'GSAC01', 'Demo@1234');
    await loginApi(ownerBCtx, 'SPR02O01', 'Demo@1234');

    const schoolBClasses = (await (await ownerBCtx.get('/api/classes')).json()).classes as Array<{
      id: string;
    }>;
    const gsaData = await (await clerkACtx.get('/api/clerk/class-assignments')).json();
    const gsat04 = gsaData.teachers.find((t: { loginCode: string }) => t.loginCode === 'GSAT04');

    if (schoolBClasses.length > 0) {
      const crossRes = await clerkACtx.post('/api/clerk/class-assignments/permanent', {
        data: {
          classId: schoolBClasses[0].id,
          teacherId: gsat04.id,
        },
      });
      expect([403, 404]).toContain(crossRes.status());
    }

    await clerkACtx.dispose();
    await ownerBCtx.dispose();
  });

  test('T8. Teacher UX flow: /teacher Home -> /sections -> /marks?tab=consolidated -> /students View 360°', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAT01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();

    // Lands cleanly on /teacher Home dashboard (no inline roll-call grid or consolidated table)
    await expect(page).toHaveURL(/\/teacher/);
    await expect(page.getByTestId('teacher-home-dashboard')).toBeVisible();
    await expect(page.getByTestId('save-attendance-btn')).toHaveCount(0);
    await expect(page.getByTestId('consolidated-marksheet-view')).toHaveCount(0);

    // Click Mapped Sections KPI -> opens /sections showing all 3 Mathematics mappings
    await page.getByTestId('kpi-sections-link').click();
    await expect(page).toHaveURL(/\/sections/);
    await expect(page.getByTestId('teacher-sections-page')).toBeVisible();
    await expect(page.getByTestId('mapped-section-card-Class 6-A-Mathematics')).toBeVisible();
    await expect(page.getByTestId('mapped-section-card-Class 7-A-Mathematics')).toBeVisible();
    await expect(page.getByTestId('mapped-section-card-Class 8-A-Mathematics')).toBeVisible();

    // Open Consolidated Sheet directly on /marks?tab=consolidated
    await page.getByTestId('sections-homeroom-card').getByRole('link', { name: /Consolidated Sheet/i }).click();
    await expect(page).toHaveURL(/\/marks\?tab=consolidated/);
    await expect(page.getByTestId('consolidated-marksheet-view')).toBeVisible();

    // Open /students -> homeroom student GSA-6A-001 opens working View 360° drawer
    await page.goto('/students');
    await expect(page.getByTestId('view-360-btn-GSA-6A-001')).toBeVisible();
    await page.getByTestId('view-360-btn-GSA-6A-001').click();
    await expect(page.getByTestId('student-360-drawer')).toBeVisible();
    await expect(page.getByTestId('student-360-parent')).toBeVisible();
    await expect(page.getByTestId('student-360-attendance')).toBeVisible();
    await page.getByTestId('student-360-close').click();

    // Subject-only class student (GSA-7A-001) shows locked Subject Only indicator
    await expect(page.getByTestId('view-360-btn-GSA-7A-001')).toHaveCount(0);
  });
});
