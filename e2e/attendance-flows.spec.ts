import { test, expect, APIRequestContext } from '@playwright/test';

const BASE_URL = 'http://localhost:3000';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(baseIso: string, deltaDays: number): string {
  const d = new Date(`${baseIso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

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

async function cycleToggleTo(
  locator: ReturnType<import('@playwright/test').Page['getByTestId']>,
  targetStatus: 'PRESENT' | 'ABSENT' | 'LEAVE'
) {
  await expect(locator).toBeVisible();
  for (let i = 0; i < 4; i++) {
    const text = await locator.innerText();
    if (text.includes(targetStatus)) return;
    await locator.click();
  }
  await expect(locator).toContainText(targetStatus);
}

test.describe('Attendance Flows Across All User Profiles', () => {
  test('A1. Cross-profile sync: TEACHER marks LEAVE -> PARENT, STUDENT & SCHOOL_OWNER reflect change', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const parentCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const studentCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const teacherCtx = await playwright.request.newContext({ baseURL: BASE_URL });

    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');
    await loginApi(parentCtx, 'GSAP01', '123456');
    await loginApi(studentCtx, 'GSAS01', '123456');
    await loginApi(teacherCtx, 'GSAT01', 'Demo@1234');

    const students = (await (await ownerCtx.get('/api/students')).json()).students as Array<{
      id: string;
      admission_no: string;
      class_id: string;
    }>;
    const aarav = students.find((s) => s.admission_no === 'GSA-6A-001')!;
    const today = todayIso();

    // Capture baseline Leave count
    const beforeParentDash = await (
      await parentCtx.get(`/api/parent/children/${aarav.id}/dashboard`)
    ).json();
    const beforeLeave = beforeParentDash.attendance.leaveDays as number;

    // Ensure baseline is PRESENT first (in case previous run ended differently)
    await teacherCtx.post('/api/attendance', {
      data: {
        classId: aarav.class_id,
        date: today,
        entries: [{ studentId: aarav.id, status: 'PRESENT' }],
      },
    });
    const baseStudentDash = await (await studentCtx.get('/api/student/dashboard')).json();
    const baseLeave = baseStudentDash.attendance.leaveDays as number;

    // Teacher marks GSA-6A-001 as LEAVE via UI
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAT01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/teacher/);
    await page.goto('/attendance');

    await cycleToggleTo(page.getByTestId('attendance-toggle-GSA-6A-001'), 'LEAVE');
    await page.getByTestId('save-attendance-btn').click();
    await expect(page.getByTestId('attendance-saved-banner')).toBeVisible();

    // Verify PARENT & STUDENT see incremented Leave count identically
    const afterParentDash = await (
      await parentCtx.get(`/api/parent/children/${aarav.id}/dashboard`)
    ).json();
    const afterStudentDash = await (await studentCtx.get('/api/student/dashboard')).json();
    expect(afterParentDash.attendance.leaveDays).toBe(baseLeave + 1);
    expect(afterStudentDash.attendance.leaveDays).toBe(baseLeave + 1);
    expect(afterParentDash.attendance.percentage).toBe(
      afterStudentDash.attendance.percentage
    );
    expect(beforeLeave).toBeGreaterThanOrEqual(0);

    // Verify SCHOOL_OWNER sees Today: LEAVE in Student 360 profile & today-summary
    const ownerProfile = await (
      await ownerCtx.get(`/api/students/${aarav.id}/profile`)
    ).json();
    expect(ownerProfile.attendance.todayStatus).toBe('LEAVE');
    const summary = await (await ownerCtx.get('/api/dashboard/today-summary')).json();
    expect(summary.today.studentAttendance.leave).toBeGreaterThanOrEqual(1);

    // Restore GSA-6A-001 back to PRESENT
    await teacherCtx.post('/api/attendance', {
      data: {
        classId: aarav.class_id,
        date: today,
        entries: [{ studentId: aarav.id, status: 'PRESENT' }],
      },
    });

    await ownerCtx.dispose();
    await parentCtx.dispose();
    await studentCtx.dispose();
    await teacherCtx.dispose();
  });

  test('A2. ADMIN_CLERK retains fallback attendance-marking permission on /attendance UI and API', async ({
    page,
    playwright,
  }) => {
    const clerkCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(clerkCtx, 'GSAC01', 'Demo@1234');
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');

    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAC01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/clerk/);

    await page.goto('/attendance');
    await expect(page.getByTestId('attendance-clerk-fallback-banner')).toBeVisible();
    await expect(page.getByTestId('attendance-toggle-GSA-6A-001')).toBeEnabled();
    await expect(page.getByTestId('save-attendance-btn')).toBeEnabled();

    // Direct POST succeeds under fallback attendance rule
    const students = (await (await ownerCtx.get('/api/students')).json()).students as Array<{
      id: string;
      admission_no: string;
      class_id: string;
    }>;
    const aarav = students.find((s) => s.admission_no === 'GSA-6A-001')!;
    const allowed = await clerkCtx.post('/api/attendance', {
      data: {
        classId: aarav.class_id,
        date: todayIso(),
        entries: [{ studentId: aarav.id, status: 'PRESENT' }],
      },
    });
    expect(allowed.status()).toBe(200);

    await clerkCtx.dispose();
    await ownerCtx.dispose();
  });

  test('A3. TEACHER class-assignment boundaries (GSAT01 blocked from Class 7-A; GSAT02 blocked from Class 6-A)', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const t1Ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    const t2Ctx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');
    await loginApi(t1Ctx, 'GSAT01', 'Demo@1234');
    await loginApi(t2Ctx, 'GSAT02', 'Demo@1234');

    const classes = (await (await ownerCtx.get('/api/classes')).json()).classes as Array<{
      id: string;
      name: string;
      section: string;
    }>;
    const class6A = classes.find((c) => c.name === 'Class 6' && c.section === 'A')!;
    const class7A = classes.find((c) => c.name === 'Class 7' && c.section === 'A')!;

    const students = (await (await ownerCtx.get('/api/students')).json()).students as Array<{
      id: string;
      class_id: string;
    }>;
    const st6A = students.find((s) => s.class_id === class6A.id)!;
    const st7A = students.find((s) => s.class_id === class7A.id)!;
    const date = '2027-01-25';

    // GSAT01 owns Class 6-A, NOT Class 7-A
    expect((await t1Ctx.get(`/api/attendance?classId=${class6A.id}&date=${date}`)).status()).toBe(200);
    expect((await t1Ctx.get(`/api/attendance?classId=${class7A.id}&date=${date}`)).status()).toBe(403);
    expect(
      (
        await t1Ctx.post('/api/attendance', {
          data: { classId: class7A.id, date, entries: [{ studentId: st7A.id, status: 'PRESENT' }] },
        })
      ).status()
    ).toBe(403);

    // GSAT02 owns Class 7-A, NOT Class 6-A
    expect((await t2Ctx.get(`/api/attendance?classId=${class7A.id}&date=${date}`)).status()).toBe(200);
    expect((await t2Ctx.get(`/api/attendance?classId=${class6A.id}&date=${date}`)).status()).toBe(403);
    expect(
      (
        await t2Ctx.post('/api/attendance', {
          data: { classId: class6A.id, date, entries: [{ studentId: st6A.id, status: 'PRESENT' }] },
        })
      ).status()
    ).toBe(403);

    await ownerCtx.dispose();
    await t1Ctx.dispose();
    await t2Ctx.dispose();
  });

  test('A4. Suspended TEACHER UI banner locks attendance on suspended date and unlocks outside range', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');

    const staff = (await (await ownerCtx.get('/api/staff')).json()).staff as Array<{
      id: string;
      login_code: string;
    }>;
    const gsat02 = staff.find((s) => s.login_code === 'GSAT02')!;
    const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const tomorrowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000 + 86400000).toISOString().slice(0, 10);

    expect(
      (
        await ownerCtx.patch(`/api/staff/${gsat02.id}/discipline`, {
          data: {
            mode: 'SUSPEND',
            from: todayIst,
            to: todayIst,
            reason: 'Scheduled review day',
          },
        })
      ).status()
    ).toBe(200);

    try {
      await page.goto('/login');
      await page.getByTestId('login-code-input').fill('GSAT02');
      await page.getByTestId('login-password-input').fill('Demo@1234');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/teacher/);
      await page.goto('/attendance');

      // Date & class are locked for teachers (no editable future/past date picker)
      await expect(page.getByTestId('attendance-date-locked')).toBeVisible();
      await expect(page.getByTestId('attendance-class-locked')).toBeVisible();
      await expect(page.getByTestId('attendance-date-input')).toHaveCount(0);

      // Suspended today -> locked banner + disabled save button
      await expect(page.getByTestId('teacher-suspended-banner')).toBeVisible();
      await expect(page.getByTestId('teacher-suspended-banner')).toContainText(
        'Scheduled review day'
      );
      await expect(page.getByTestId('save-attendance-btn')).toBeDisabled();

      // Reinstated -> banner gone, save enabled
      await ownerCtx.patch(`/api/staff/${gsat02.id}/discipline`, {
        data: { mode: 'REINSTATE' },
      });
      await page.reload();
      await expect(page.getByTestId('teacher-suspended-banner')).toHaveCount(0);
      await expect(page.getByTestId('save-attendance-btn')).toBeEnabled();

      // Teacher cannot POST future attendance date
      const t2Ctx = await playwright.request.newContext({ baseURL: BASE_URL });
      await loginApi(t2Ctx, 'GSAT02', 'Demo@1234');
      const students = (await (await ownerCtx.get('/api/students')).json()).students as Array<{
        id: string;
        admission_no: string;
        class_id: string;
      }>;
      const st7A = students.find((s) => s.admission_no === 'GSA-7A-001')!;
      const futurePost = await t2Ctx.post('/api/attendance', {
        data: {
          classId: st7A.class_id,
          date: tomorrowIst,
          entries: [{ studentId: st7A.id, status: 'PRESENT' }],
        },
      });
      expect(futurePost.status()).toBe(403);
      await t2Ctx.dispose();
    } finally {
      // Restore GSAT02 active
      await ownerCtx.patch(`/api/staff/${gsat02.id}/discipline`, {
        data: { mode: 'REINSTATE' },
      });
    }

    await ownerCtx.dispose();
  });

  test('A5. Date-bounded student rustication: enabled today, locked on rusticated tomorrow', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');

    const students = (await (await ownerCtx.get('/api/students')).json()).students as Array<{
      id: string;
      admission_no: string;
    }>;
    const student = students.find((s) => s.admission_no === 'GSA-6A-002')!;
    const today = todayIso();
    const tomorrow = addDaysIso(today, 1);

    // Rusticate for TOMORROW only
    await ownerCtx.patch(`/api/students/${student.id}/rusticate`, {
      data: {
        mode: 'TEMPORARY',
        from: tomorrow,
        to: tomorrow,
        reason: 'One-day suspension tomorrow',
      },
    });

    // Use ADMIN_CLERK (who has the editable date picker for audits/fallback)
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAC01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/clerk/);
    await page.goto('/attendance');

    // Today: student is NOT locked
    await page.getByTestId('attendance-date-input').fill(today);
    await expect(page.getByTestId('attendance-toggle-GSA-6A-002')).toBeEnabled();
    await expect(page.getByTestId('attendance-rusticated-badge-GSA-6A-002')).toHaveCount(0);

    // Tomorrow: student IS locked with Rusticated badge
    await page.getByTestId('attendance-date-input').fill(tomorrow);
    await expect(page.getByTestId('attendance-rusticated-badge-GSA-6A-002')).toBeVisible();
    await expect(page.getByTestId('attendance-toggle-GSA-6A-002')).toBeDisabled();

    // Reinstate to keep seed state clean
    await ownerCtx.patch(`/api/students/${student.id}/rusticate`, {
      data: { mode: 'REINSTATE' },
    });

    await ownerCtx.dispose();
  });

  test('A6. Multi-child sibling attendance independence on PARENT portal switcher', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const teacherCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const parentCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');
    await loginApi(teacherCtx, 'GSAT01', 'Demo@1234');
    await loginApi(parentCtx, 'GSAP01', '123456');

    const children = (await (await parentCtx.get('/api/parent/children')).json()).children as Array<{
      id: string;
      fullName: string;
      admissionNo: string;
    }>;
    expect(children.length).toBeGreaterThanOrEqual(2);
    const [child1, child2] = children;

    const class6A = (await (await ownerCtx.get('/api/classes')).json()).classes.find(
      (c: { name: string; section: string }) => c.name === 'Class 6' && c.section === 'A'
    );
    const date = '2027-01-28';
    const seedRes = await ownerCtx.post('/api/attendance', {
      data: {
        classId: class6A.id,
        date,
        entries: [
          { studentId: child1.id, status: 'PRESENT' },
          { studentId: child2.id, status: 'ABSENT' },
        ],
      },
    });
    expect(seedRes.status()).toBe(200);

    const d1 = await (await parentCtx.get(`/api/parent/children/${child1.id}/dashboard`)).json();
    const d2 = await (await parentCtx.get(`/api/parent/children/${child2.id}/dashboard`)).json();
    expect(d2.attendance.absentDays).toBeGreaterThan(d1.attendance.absentDays);

    // UI child switcher shows each child's own name & percentage
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAP01');
    await page.getByTestId('login-password-input').fill('123456');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/parent/);

    await expect(page.getByTestId('parent-student-header')).toContainText(child1.fullName);
    await expect(page.getByTestId('parent-attendance-pct')).toContainText(`${d1.attendance.percentage}%`);

    await page
      .getByTestId('parent-child-switcher')
      .getByRole('button', { name: new RegExp(child2.fullName) })
      .click();
    await expect(page.getByTestId('parent-student-header')).toContainText(child2.fullName);
    await expect(page.getByTestId('parent-attendance-pct')).toContainText(`${d2.attendance.percentage}%`);

    // Restore both PRESENT on that synthetic date
    await teacherCtx.post('/api/attendance', {
      data: {
        classId: class6A.id,
        date,
        entries: [
          { studentId: child1.id, status: 'PRESENT' },
          { studentId: child2.id, status: 'PRESENT' },
        ],
      },
    });

    await ownerCtx.dispose();
    await teacherCtx.dispose();
    await parentCtx.dispose();
  });

  test('A7. ADMIN_CLERK staff attendance cycle (LEAVE/ABSENT) persists on reload & syncs to /staff drawer', async ({
    page,
    playwright,
  }) => {
    const clerkCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(clerkCtx, 'GSAC01', 'Demo@1234');
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');

    const testDate = '2027-01-20';
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAC01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/clerk/);

    await page.getByTestId('staff-attendance-date').fill(testDate);
    await cycleToggleTo(page.getByTestId('staff-att-toggle-GSAT01'), 'LEAVE');
    await cycleToggleTo(page.getByTestId('staff-att-toggle-GSAT02'), 'ABSENT');
    await page.getByTestId('save-staff-attendance-btn').click();
    await expect(page.getByTestId('staff-attendance-saved-banner')).toBeVisible();

    // Reload and verify persisted
    await page.reload();
    await page.getByTestId('staff-attendance-date').fill(testDate);
    await expect(page.getByTestId('staff-att-toggle-GSAT01')).toContainText('LEAVE');
    await expect(page.getByTestId('staff-att-toggle-GSAT02')).toContainText('ABSENT');

    // Verify API matches
    const sheet = await (await ownerCtx.get(`/api/staff-attendance?date=${testDate}`)).json();
    expect(sheet.isMarked).toBe(true);
    expect(sheet.staff.find((s: { loginCode: string }) => s.loginCode === 'GSAT01').status).toBe('LEAVE');
    expect(sheet.staff.find((s: { loginCode: string }) => s.loginCode === 'GSAT02').status).toBe('ABSENT');

    // Verify SCHOOL_OWNER sees YTD summary inside /staff drawer
    await page.getByTestId('logout-btn').click();
    await page.getByTestId('confirm-logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/staff');
    await page.getByTestId('staff-row-GSAT01').locator('button').first().click();
    await expect(page.getByTestId('staff-drawer-attendance')).toContainText('YTD');

    // Restore both to PRESENT for clean repeatable runs
    await clerkCtx.post('/api/staff-attendance', {
      data: {
        date: testDate,
        entries: [
          { userId: sheet.staff.find((s: { loginCode: string }) => s.loginCode === 'GSAT01').id, status: 'PRESENT' },
          { userId: sheet.staff.find((s: { loginCode: string }) => s.loginCode === 'GSAT02').id, status: 'PRESENT' },
        ],
      },
    });

    await clerkCtx.dispose();
    await ownerCtx.dispose();
  });

  test('A8. PARENT, STUDENT & TEACHER attendance RBAC guards and UI redirects', async ({
    page,
    playwright,
  }) => {
    const parentCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const studentCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const teacherCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(parentCtx, 'GSAP01', '123456');
    await loginApi(studentCtx, 'GSAS01', '123456');
    await loginApi(teacherCtx, 'GSAT01', 'Demo@1234');

    const fakeUuid = '11111111-1111-4111-8111-111111111111';
    const today = todayIso();

    for (const ctx of [parentCtx, studentCtx]) {
      expect((await ctx.get(`/api/attendance?classId=${fakeUuid}&date=${today}`)).status()).toBe(403);
      expect(
        (
          await ctx.post('/api/attendance', {
            data: { classId: fakeUuid, date: today, entries: [{ studentId: fakeUuid, status: 'PRESENT' }] },
          })
        ).status()
      ).toBe(403);
      expect((await ctx.get(`/api/staff-attendance?date=${today}`)).status()).toBe(403);
      expect(
        (
          await ctx.post('/api/staff-attendance', {
            data: { date: today, entries: [{ userId: fakeUuid, status: 'PRESENT' }] },
          })
        ).status()
      ).toBe(403);
    }

    // Teacher blocked from staff attendance
    expect((await teacherCtx.get(`/api/staff-attendance?date=${today}`)).status()).toBe(403);
    expect(
      (
        await teacherCtx.post('/api/staff-attendance', {
          data: { date: today, entries: [{ userId: fakeUuid, status: 'PRESENT' }] },
        })
      ).status()
    ).toBe(403);

    // Direct navigation to /attendance redirects PARENT -> /parent and STUDENT -> /student
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAP01');
    await page.getByTestId('login-password-input').fill('123456');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/parent/);
    await page.goto('/attendance');
    await expect(page).toHaveURL(/\/parent/);
    await expect(page.getByTestId('parent-student-header')).toBeVisible();

    await page.getByTestId('logout-btn').click();
    await page.getByTestId('confirm-logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('login-code-input').fill('GSAS01');
    await page.getByTestId('login-password-input').fill('123456');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/student/);
    await page.goto('/attendance');
    await expect(page).toHaveURL(/\/student/);
    await expect(page.getByTestId('student-header')).toBeVisible();

    await parentCtx.dispose();
    await studentCtx.dispose();
    await teacherCtx.dispose();
  });

  test('A9. Cross-tenant attendance isolation & invalid input validation (400 / 403 / 404)', async ({
    playwright,
  }) => {
    const ownerACtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const ownerBCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const clerkACtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerACtx, 'GSAO01', 'Demo@1234');
    await loginApi(ownerBCtx, 'SPR02O01', 'Demo@1234');
    await loginApi(clerkACtx, 'GSAC01', 'Demo@1234');

    const gsaClasses = (await (await ownerACtx.get('/api/classes')).json()).classes as Array<{ id: string }>;
    const gsaClassId = gsaClasses[0].id;
    const sprStudents = (await (await ownerBCtx.get('/api/students')).json()).students as Array<{ id: string }>;
    const sprStudentId = sprStudents[0].id;
    const sprOwnerId = (await (await ownerBCtx.get('/api/auth/me')).json()).user.userId as string;
    const date = '2027-01-29';

    // SPR02 owner cannot read or write GSA class attendance
    expect((await ownerBCtx.get(`/api/attendance?classId=${gsaClassId}&date=${date}`)).status()).toBe(404);
    expect(
      (
        await ownerBCtx.post('/api/attendance', {
          data: { classId: gsaClassId, date, entries: [{ studentId: sprStudentId, status: 'PRESENT' }] },
        })
      ).status()
    ).toBe(404);

    // GSA owner cannot sneak SPR02 student into GSA attendance sheet
    expect(
      (
        await ownerACtx.post('/api/attendance', {
          data: { classId: gsaClassId, date, entries: [{ studentId: sprStudentId, status: 'PRESENT' }] },
        })
      ).status()
    ).toBe(403);

    // GSA clerk cannot mark SPR02 user in staff attendance
    expect(
      (
        await clerkACtx.post('/api/staff-attendance', {
          data: { date, entries: [{ userId: sprOwnerId, status: 'PRESENT' }] },
        })
      ).status()
    ).toBe(403);

    // Bad query/body inputs return 400
    expect((await ownerACtx.get('/api/attendance')).status()).toBe(400);
    expect((await ownerACtx.get(`/api/attendance?classId=${gsaClassId}&date=2027/01/29`)).status()).toBe(400);
    expect((await clerkACtx.get('/api/staff-attendance?date=bad-date')).status()).toBe(400);
    expect(
      (await ownerACtx.post('/api/attendance', { data: { classId: gsaClassId, date, entries: [] } })).status()
    ).toBe(400);
    expect(
      (
        await ownerACtx.post('/api/attendance', {
          data: { classId: gsaClassId, date, entries: [{ studentId: sprStudentId, status: 'SICK' }] },
        })
      ).status()
    ).toBe(400);

    await ownerACtx.dispose();
    await ownerBCtx.dispose();
    await clerkACtx.dispose();
  });

  test('A10. Unmarked future date defaults to PRESENT (isMarked: false) & today-summary tracks marked classes', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    const teacherCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');
    await loginApi(teacherCtx, 'GSAT01', 'Demo@1234');

    const classes = (await (await ownerCtx.get('/api/classes')).json()).classes as Array<{
      id: string;
      name: string;
      section: string;
    }>;
    const class6A = classes.find((c) => c.name === 'Class 6' && c.section === 'A')!;
    const futureDate = '2027-08-10';

    const futureSheet = await (
      await teacherCtx.get(`/api/attendance?classId=${class6A.id}&date=${futureDate}`)
    ).json();
    expect(futureSheet.isMarked).toBe(false);
    expect(
      futureSheet.students.every((s: { status: string }) => s.status === 'PRESENT')
    ).toBe(true);

    // Ensure Class 6-A has at least 1 marked entry today -> absent from unmarkedClasses on today-summary
    const eligible = futureSheet.students.find((s: { isRusticated: boolean }) => !s.isRusticated);
    await teacherCtx.post('/api/attendance', {
      data: {
        classId: class6A.id,
        date: todayIso(),
        entries: [{ studentId: eligible.id, status: 'PRESENT' }],
      },
    });
    const summary = await (await ownerCtx.get('/api/dashboard/today-summary')).json();
    expect(summary.today.studentAttendance.markedCount).toBeGreaterThan(0);
    expect(summary.unmarkedClasses.some((c: { id: string }) => c.id === class6A.id)).toBe(false);

    await ownerCtx.dispose();
    await teacherCtx.dispose();
  });

  test('A11. SCHOOL_OWNER oversight: Attendance tab hidden, audit read allowed, rusticated POST blocked', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: BASE_URL });
    await loginApi(ownerCtx, 'GSAO01', 'Demo@1234');

    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await expect(page.locator('header nav')).not.toContainText('Attendance');

    const students = (await (await ownerCtx.get('/api/students')).json()).students as Array<{
      id: string;
      admission_no: string;
      class_id: string;
    }>;
    const rusticated = students.find((s) => s.admission_no === 'GSA-6A-004')!;
    expect(
      (await ownerCtx.get(`/api/attendance?classId=${rusticated.class_id}&date=${todayIso()}`)).status()
    ).toBe(200);
    expect(
      (
        await ownerCtx.post('/api/attendance', {
          data: {
            classId: rusticated.class_id,
            date: todayIso(),
            entries: [{ studentId: rusticated.id, status: 'PRESENT' }],
          },
        })
      ).status()
    ).toBe(403);

    await ownerCtx.dispose();
  });
});
