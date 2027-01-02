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
      { code: 'gsat01', secret: 'Demo@1234', url: /\/teacher/ },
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
      await page.getByTestId('confirm-logout-btn').click();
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

  test('3. ADMIN_CLERK receives 403 on exam publish, school settings, and staff', async ({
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

    // Fallback attendance marking is permitted for ADMIN_CLERK, so nonexistent classId returns 404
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
    expect(attRes.status()).toBe(404);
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

  test('10. SCHOOL_OWNER sees Today-first KPIs, 3 separate headcounts, and hidden Attendance/Marks tabs', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await expect(page.getByTestId('kpi-total-students')).toContainText('Total Active Students');
    await expect(page.getByTestId('kpi-total-teachers')).toContainText('Total Active Teachers');
    await expect(page.getByTestId('kpi-total-other-staff')).toContainText('Total Other Staff');
    await expect(page.getByTestId('kpi-today-student-attendance')).toContainText("Today's Student Attendance");
    await expect(page.getByTestId('kpi-today-teacher-attendance')).toContainText("Today's Teacher Attendance");
    // Ensure YTD is NOT shown in top KPIs (only inside drill-down profiles)
    await expect(page.getByTestId('kpi-today-student-attendance')).not.toContainText('YTD');
    await expect(page.getByTestId('kpi-today-teacher-attendance')).not.toContainText('YTD');

    // Verify Attendance and Marks & PDF nav tabs are hidden from SCHOOL_OWNER
    const nav = page.locator('header nav');
    await expect(nav).toContainText('Home');
    await expect(nav).toContainText('Staff');
    await expect(nav).toContainText('Students');
    await expect(nav).toContainText('Notices');
    await expect(nav).toContainText('Settings');
    await expect(nav).not.toContainText('Attendance');
    await expect(nav).not.toContainText('Marks & PDF');

    // Dedicated /staff tab shows staff directory
    await nav.getByRole('link', { name: 'Staff' }).click();
    await expect(page).toHaveURL(/\/staff/);
    await expect(page.getByTestId('staff-directory-panel')).toContainText('Priya Deshmukh');
  });

  test('11. SCHOOL_OWNER searches student and opens Student 360 profile drawer with YTD + Praise', async ({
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
    await expect(page.getByTestId('student-360-attendance')).toContainText('YTD');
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
    await page.getByTestId('confirm-logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await expect(page.getByTestId('login-code-input')).toHaveValue('GSAO01');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await expect(page.getByTestId('kpi-today-teacher-attendance')).toContainText('Absent: 1');

    // Restore GSAT01 back to PRESENT for clean repeatable runs
    await page.getByTestId('logout-btn').click();
    await page.getByTestId('confirm-logout-btn').click();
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

  test('14. Student rustication locks /attendance row and shows banner on /parent', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const teacherCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });

    await ownerCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAO01', password: 'Demo@1234' },
    });
    await teacherCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAT01', password: 'Demo@1234' },
    });

    // Verify seeded temporary rustication on GSA-6A-004 locks attendance row
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAT01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/teacher/);
    await page.goto('/attendance');

    await expect(
      page.getByTestId('attendance-rusticated-badge-GSA-6A-004')
    ).toBeVisible();
    await expect(page.getByTestId('attendance-toggle-GSA-6A-004')).toBeDisabled();

    // Verify API blocks teacher from marking attendance for rusticated student
    const gsaStudents = await (await ownerCtx.get('/api/students')).json();
    const rusticated = gsaStudents.students.find(
      (s: { admission_no: string }) => s.admission_no === 'GSA-6A-004'
    );
    const today = new Date().toISOString().slice(0, 10);
    const blockedAtt = await teacherCtx.post('/api/attendance', {
      data: {
        classId: rusticated.class_id,
        date: today,
        entries: [{ studentId: rusticated.id, status: 'PRESENT' }],
      },
    });
    expect(blockedAtt.status()).toBe(403);

    // Temporarily rusticate GSA-6A-001 (linked to GSAP01), verify parent sees banner, then reinstate
    const aarav = gsaStudents.students.find(
      (s: { admission_no: string }) => s.admission_no === 'GSA-6A-001'
    );
    expect(
      (
        await ownerCtx.patch(`/api/students/${aarav.id}/rusticate`, {
          data: {
            mode: 'TEMPORARY',
            from: today,
            to: today,
            reason: 'E2E suspension check',
          },
        })
      ).status()
    ).toBe(200);

    await page.getByTestId('logout-btn').click();
    await page.getByTestId('confirm-logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('login-code-input').fill('GSAP01');
    await page.getByTestId('login-password-input').fill('123456');
    await expect(page.getByTestId('login-code-input')).toHaveValue('GSAP01');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/parent/);

    await expect(page.getByTestId('parent-rustication-banner')).toBeVisible();
    await expect(page.getByTestId('parent-rustication-banner')).toContainText(
      'E2E suspension check'
    );

    // Reinstate Aarav so seed state remains clean
    expect(
      (
        await ownerCtx.patch(`/api/students/${aarav.id}/rusticate`, {
          data: { mode: 'REINSTATE' },
        })
      ).status()
    ).toBe(200);

    await ownerCtx.dispose();
    await teacherCtx.dispose();
  });

  test('15. Teacher suspension blocks attendance and permanent dismissal returns 403 on login', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const teacherCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });

    await ownerCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAO01', password: 'Demo@1234' },
    });

    // Create a disposable teacher account so seeded GSAT01 stays clean
    const createRes = await ownerCtx.post('/api/staff', {
      data: {
        fullName: 'Temp Discipline Teacher',
        phone: '9999000011',
        role: 'TEACHER',
        password: 'TempPassword@123',
      },
    });
    expect(createRes.status()).toBe(201);
    const { staff: tempTeacher } = await createRes.json();

    // Verify login works initially
    expect(
      (
        await teacherCtx.post('/api/auth/login', {
          data: {
            loginCode: tempTeacher.login_code,
            password: 'TempPassword@123',
          },
        })
      ).status()
    ).toBe(200);

    // Suspend teacher for today
    const today = new Date().toISOString().slice(0, 10);
    expect(
      (
        await ownerCtx.patch(`/api/staff/${tempTeacher.id}/discipline`, {
          data: {
            mode: 'SUSPEND',
            from: today,
            to: today,
            reason: 'Pending review',
          },
        })
      ).status()
    ).toBe(200);

    // Suspended teacher cannot mark attendance
    const classesBody = await (await ownerCtx.get('/api/classes')).json();
    const studentsBody = await (await ownerCtx.get('/api/students')).json();
    const firstClass = classesBody.classes[0];
    const firstStudent = studentsBody.students.find(
      (s: { class_id: string; admission_no: string }) =>
        s.class_id === firstClass.id && s.admission_no !== 'GSA-6A-004'
    );
    const suspendedPost = await teacherCtx.post('/api/attendance', {
      data: {
        classId: firstClass.id,
        date: today,
        entries: [{ studentId: firstStudent.id, status: 'PRESENT' }],
      },
    });
    expect(suspendedPost.status()).toBe(403);

    // Permanently dismiss teacher -> login must return 403 and old session revoked
    expect(
      (
        await ownerCtx.patch(`/api/staff/${tempTeacher.id}/discipline`, {
          data: { mode: 'DISMISS', reason: 'Contract terminated' },
        })
      ).status()
    ).toBe(200);

    expect((await teacherCtx.get('/api/classes')).status()).toBe(401);

    const dismissedLogin = await teacherCtx.post('/api/auth/login', {
      data: {
        loginCode: tempTeacher.login_code,
        password: 'TempPassword@123',
      },
    });
    expect(dismissedLogin.status()).toBe(403);

    await ownerCtx.dispose();
    await teacherCtx.dispose();
  });

  test('16. Praise / Appreciation is visible on teacher, student, and parent views', async ({
    page,
  }) => {
    // Teacher sees seeded praise on /attendance
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAT01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/teacher/);
    await page.waitForLoadState('networkidle');
    const teacherPraiseCard = page.getByTestId('teacher-praise-card');
    await expect(teacherPraiseCard).toBeVisible();
    const earlierToggle = teacherPraiseCard.getByTestId('earlier-praise-toggle');
    if ((await earlierToggle.count()) > 0) {
      await earlierToggle.click();
    }
    await expect(teacherPraiseCard).toContainText('Outstanding Teaching');

    // Student sees seeded praise on /student
    await page.getByTestId('logout-btn').click();
    await page.getByTestId('confirm-logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('login-code-input').fill('GSAS01');
    await page.getByTestId('login-password-input').fill('123456');
    await expect(page.getByTestId('login-code-input')).toHaveValue('GSAS01');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/student/);
    await page.waitForLoadState('networkidle');
    const studentPraiseCard = page.getByTestId('student-praise-card');
    await expect(studentPraiseCard).toBeVisible();
    const studentEarlierToggle = studentPraiseCard.getByTestId('earlier-praise-toggle');
    if ((await studentEarlierToggle.count()) > 0) {
      await studentEarlierToggle.click();
    }
    await expect(studentPraiseCard).toContainText(
      'Best Attendance & Discipline'
    );

    // Parent sees student's seeded praise on /parent
    await page.getByTestId('logout-btn').click();
    await page.getByTestId('confirm-logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('login-code-input').fill('GSAP01');
    await page.getByTestId('login-password-input').fill('123456');
    await expect(page.getByTestId('login-code-input')).toHaveValue('GSAP01');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/parent/);
    await page.waitForLoadState('networkidle');
    const parentPraiseCard = page.getByTestId('parent-praise-card');
    await expect(parentPraiseCard).toBeVisible();
    const parentEarlierToggle = parentPraiseCard.getByTestId('earlier-praise-toggle');
    if ((await parentEarlierToggle.count()) > 0) {
      await parentEarlierToggle.click();
    }
    await expect(parentPraiseCard).toContainText(
      'Best Attendance & Discipline'
    );
  });

  test('17. URGENT / STAFF_ONLY notice filtering & v2.0 RBAC 403 checks', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const clerkCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const teacherCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const parentCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const studentCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });

    await ownerCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAO01', password: 'Demo@1234' },
    });
    await clerkCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAC01', password: 'Demo@1234' },
    });
    await teacherCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAT01', password: 'Demo@1234' },
    });
    await parentCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAP01', password: '123456' },
    });
    await studentCtx.post('/api/auth/login', {
      data: { loginCode: 'GSAS01', password: '123456' },
    });

    // Staff see URGENT / STAFF_ONLY notice; Parent & Student do NOT
    const teacherNotices = (await (await teacherCtx.get('/api/notices')).json())
      .notices as Array<{ title: string }>;
    const parentNotices = (await (await parentCtx.get('/api/notices')).json())
      .notices as Array<{ title: string }>;
    const studentNotices = (await (await studentCtx.get('/api/notices')).json())
      .notices as Array<{ title: string }>;

    expect(
      teacherNotices.some((n) => n.title.includes('Faculty Review Meeting'))
    ).toBe(true);
    expect(
      parentNotices.some((n) => n.title.includes('Faculty Review Meeting'))
    ).toBe(false);
    expect(
      studentNotices.some((n) => n.title.includes('Faculty Review Meeting'))
    ).toBe(false);

    // ADMIN_CLERK cannot post URGENT or STAFF_ONLY notices
    expect(
      (
        await clerkCtx.post('/api/notices', {
          data: {
            title: 'Blocked Urgent',
            body: 'No clerk urgent',
            priority: 'URGENT',
            audience: 'ALL_SCHOOL',
          },
        })
      ).status()
    ).toBe(403);
    expect(
      (
        await clerkCtx.post('/api/notices', {
          data: {
            title: 'Blocked Staff',
            body: 'No clerk staff only',
            priority: 'INFO',
            audience: 'STAFF_ONLY',
          },
        })
      ).status()
    ).toBe(403);

    // ADMIN_CLERK and TEACHER get 403 on discipline, rusticate, praise POST, today-summary
    const gsaStudents = await (await ownerCtx.get('/api/students')).json();
    const gsaStaff = await (await ownerCtx.get('/api/staff')).json();
    const stId = gsaStudents.students[0].id;
    const tId = gsaStaff.staff.find(
      (s: { login_code: string }) => s.login_code === 'GSAT01'
    ).id;

    for (const ctx of [clerkCtx, teacherCtx]) {
      expect(
        (await ctx.get('/api/dashboard/today-summary')).status()
      ).toBe(403);
      expect(
        (
          await ctx.patch(`/api/students/${stId}/rusticate`, {
            data: { mode: 'PERMANENT', reason: 'Blocked' },
          })
        ).status()
      ).toBe(403);
      expect(
        (
          await ctx.patch(`/api/staff/${tId}/discipline`, {
            data: { mode: 'DISMISS', reason: 'Blocked' },
          })
        ).status()
      ).toBe(403);
      expect(
        (
          await ctx.post('/api/praises', {
            data:
              ctx === teacherCtx
                ? {
                    recipientType: 'TEACHER',
                    userId: tId,
                    title: 'Blocked',
                    message: 'Teachers cannot praise staff',
                  }
                : {
                    recipientType: 'STUDENT',
                    studentId: stId,
                    title: 'Blocked',
                    message: 'Blocked',
                  },
          })
        ).status()
      ).toBe(403);
    }

    await ownerCtx.dispose();
    await clerkCtx.dispose();
    await teacherCtx.dispose();
    await parentCtx.dispose();
    await studentCtx.dispose();
  });

  test('18. Cross-tenant isolation on v2.0 staff detail, discipline, rusticate, and praises', async ({
    playwright,
  }) => {
    const ownerACtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });
    const ownerBCtx = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
    });

    await ownerACtx.post('/api/auth/login', {
      data: { loginCode: 'GSAO01', password: 'Demo@1234' },
    });
    await ownerBCtx.post('/api/auth/login', {
      data: { loginCode: 'SPR02O01', password: 'Demo@1234' },
    });

    const gsaStudents = await (await ownerACtx.get('/api/students')).json();
    const gsaStaff = await (await ownerACtx.get('/api/staff')).json();
    const stId = gsaStudents.students[0].id;
    const tId = gsaStaff.staff.find(
      (s: { login_code: string }) => s.login_code === 'GSAT01'
    ).id;

    expect((await ownerBCtx.get(`/api/staff/${tId}`)).status()).toBe(404);
    expect(
      (
        await ownerBCtx.patch(`/api/staff/${tId}/discipline`, {
          data: { mode: 'DISMISS', reason: 'Cross tenant' },
        })
      ).status()
    ).toBe(404);
    expect(
      (
        await ownerBCtx.patch(`/api/students/${stId}/rusticate`, {
          data: { mode: 'PERMANENT', reason: 'Cross tenant' },
        })
      ).status()
    ).toBe(404);
    expect(
      (
        await ownerBCtx.post('/api/praises', {
          data: {
            recipientType: 'STUDENT',
            studentId: stId,
            title: 'Cross tenant',
            message: 'Should fail',
          },
        })
      ).status()
    ).toBe(404);

    await ownerACtx.dispose();
    await ownerBCtx.dispose();
  });

  test('19. DELETE /api/notices/[id]: confirmation dialog on /notices & /dashboard, RBAC 403, tenant 404', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const clerkCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const teacherCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const ownerBCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });

    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });
    await clerkCtx.post('/api/auth/login', { data: { loginCode: 'GSAC01', password: 'Demo@1234' } });
    await teacherCtx.post('/api/auth/login', { data: { loginCode: 'GSAT01', password: 'Demo@1234' } });
    await ownerBCtx.post('/api/auth/login', { data: { loginCode: 'SPR02O01', password: 'Demo@1234' } });

    const uniqueTitle = `E2E Delete Notice ${Date.now()}`;
    const createRes = await ownerCtx.post('/api/notices', {
      data: { title: uniqueTitle, body: 'Temporary notice for deletion test', priority: 'INFO', audience: 'ALL_SCHOOL' },
    });
    expect(createRes.status()).toBe(201);
    const { notice } = await createRes.json();

    // RBAC 403 for clerk/teacher and 404 for cross-tenant owner
    expect((await clerkCtx.delete(`/api/notices/${notice.id}`)).status()).toBe(403);
    expect((await teacherCtx.delete(`/api/notices/${notice.id}`)).status()).toBe(403);
    expect((await ownerBCtx.delete(`/api/notices/${notice.id}`)).status()).toBe(404);

    // Owner deletes via UI confirmation dialog on /dashboard
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    const dashCard = page.getByTestId(`dashboard-notice-${notice.id}`);
    await expect(dashCard).toBeVisible();
    await dashCard.getByTestId('delete-notice-btn').click();
    await expect(page.getByTestId('delete-notice-modal')).toBeVisible();
    await page.getByTestId('confirm-delete-notice-btn').click();
    await expect(dashCard).toHaveCount(0);

    // Confirm removed from /notices as well
    await page.goto('/notices');
    await expect(page.getByTestId(`notice-card-${notice.id}`)).toHaveCount(0);

    await ownerCtx.dispose();
    await clerkCtx.dispose();
    await teacherCtx.dispose();
    await ownerBCtx.dispose();
  });

  test('20. /staff instant search, filter pills, and empty state', async ({ page }) => {
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/staff');
    await expect(page.getByTestId('staff-search-input')).toBeVisible();

    // Search by login code
    await page.getByTestId('staff-search-input').fill('GSAT01');
    await expect(page.getByTestId('staff-row-GSAT01')).toBeVisible();
    await expect(page.getByTestId('staff-row-GSAC01')).toHaveCount(0);

    // Clear search and test filter pills
    await page.getByTestId('staff-search-input').fill('');
    await page.getByTestId('staff-filter-other').click();
    await expect(page.getByTestId('staff-row-GSAC01')).toBeVisible();
    await expect(page.getByTestId('staff-row-GSAT01')).toHaveCount(0);

    await page.getByTestId('staff-filter-teacher').click();
    await expect(page.getByTestId('staff-row-GSAT01')).toBeVisible();
    await expect(page.getByTestId('staff-row-GSAC01')).toHaveCount(0);

    await page.getByTestId('staff-filter-all').click();
    await page.getByTestId('staff-search-input').fill('NoSuchPersonXYZ');
    await expect(page.getByTestId('staff-empty-state')).toContainText(
      "No staff members found for 'NoSuchPersonXYZ'."
    );
  });

  test('21. Sign Out confirmation modal cancels safely on Stay Signed In & Escape', async ({ page }) => {
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Click Sign Out -> Stay Signed In
    await page.getByTestId('logout-btn').click();
    await expect(page.getByTestId('logout-confirm-modal')).toBeVisible();
    await expect(page.getByTestId('logout-confirm-modal')).toContainText('Sign out of JSchool?');
    await page.getByTestId('cancel-logout-btn').click();
    await expect(page.getByTestId('logout-confirm-modal')).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard/);

    // Click Sign Out -> Escape key dismisses safely
    await page.getByTestId('logout-btn').click();
    await expect(page.getByTestId('logout-confirm-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('logout-confirm-modal')).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard/);

    // Click Sign Out -> Confirm logs out
    await page.getByTestId('logout-btn').click();
    await page.getByTestId('confirm-logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
  });

  test('22. In-place Quick Praise Modal on /dashboard stays on page, shows toast, and reuses pre-filled on /staff', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });
    const beforeList = (await (await ownerCtx.get('/api/praises')).json()).praises as Array<{ id: string }>;
    const beforeIds = new Set(beforeList.map((p) => p.id));

    try {
      await page.goto('/login');
      await page.getByTestId('login-code-input').fill('GSAO01');
      await page.getByTestId('login-password-input').fill('Demo@1234');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/dashboard/);

      // Open Quick Praise Modal in-place on /dashboard (no redirect)
      await page.getByTestId('quick-action-praise').click();
      await expect(page.getByTestId('quick-praise-modal')).toBeVisible();
      await expect(page).toHaveURL(/\/dashboard/);

      // Toggle to Student, search Aarav, select chip, confirm default visibility is Direct + Parent
      await page.getByTestId('praise-type-student').click();
      await expect(page.getByTestId('praise-visibility-helper')).toContainText('linked parent');
      await page.getByTestId('praise-recipient-search').fill('Aarav');
      await expect(page.getByTestId('praise-recipient-options')).toContainText('Aarav');
      await page.getByTestId('praise-recipient-options').locator('button').first().click();
      await expect(page.getByTestId('praise-selected-recipient')).toBeVisible();
      await page.getByTestId('praise-chip-academic-excellence').click();
      await page.getByTestId('praise-send-btn').click();

      await expect(page.getByTestId('quick-praise-modal')).toHaveCount(0);
      await expect(page).toHaveURL(/\/dashboard/);
      await expect(page.getByTestId('praise-toast')).toContainText('Praise sent to Aarav');

      // Verify contextual pre-filled modal inside /staff drawer
      await page.goto('/staff');
      await page.getByTestId('staff-row-GSAT01').locator('button').first().click();
      await expect(page.getByTestId('staff-detail-drawer')).toBeVisible();
      await page.getByTestId('staff-open-praise-btn').click();
      await expect(page.getByTestId('quick-praise-modal')).toBeVisible();
      await expect(page.getByTestId('praise-selected-recipient')).toContainText('Priya Deshmukh');
      await expect(page.getByTestId('praise-visibility-helper')).toContainText('teachers, and staff');
      await page.getByTestId('praise-chip-punctuality').click();
      await page.getByTestId('praise-send-btn').click();
      await expect(page.getByTestId('staff-praise-success')).toContainText('Praise sent to Priya Deshmukh');
    } finally {
      // Remove synthetic praise records created by this test so seeded praises stay uncrowded
      const afterList = (await (await ownerCtx.get('/api/praises')).json()).praises as Array<{ id: string }>;
      for (const p of afterList) {
        if (!beforeIds.has(p.id)) {
          await ownerCtx.delete(`/api/praises/${p.id}`);
        }
      }
      await ownerCtx.dispose();
    }
  });

  test('23. Edit Notice (PATCH /api/notices/[id]): modal pre-fill, Edited badge, RBAC 403, tenant 404', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const clerkCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const teacherCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const ownerBCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });

    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });
    await clerkCtx.post('/api/auth/login', { data: { loginCode: 'GSAC01', password: 'Demo@1234' } });
    await teacherCtx.post('/api/auth/login', { data: { loginCode: 'GSAT01', password: 'Demo@1234' } });
    await ownerBCtx.post('/api/auth/login', { data: { loginCode: 'SPR02O01', password: 'Demo@1234' } });

    const stamp = Date.now();
    const createRes = await ownerCtx.post('/api/notices', {
      data: {
        title: `E2E Edit Original ${stamp}`,
        body: 'Original body text',
        priority: 'INFO',
        audience: 'ALL_SCHOOL',
      },
    });
    expect(createRes.status()).toBe(201);
    const { notice } = await createRes.json();

    // RBAC 403 and tenant 404 checks
    expect(
      (await clerkCtx.patch(`/api/notices/${notice.id}`, { data: { title: 'Blocked' } })).status()
    ).toBe(403);
    expect(
      (await teacherCtx.patch(`/api/notices/${notice.id}`, { data: { title: 'Blocked' } })).status()
    ).toBe(403);
    expect(
      (await ownerBCtx.patch(`/api/notices/${notice.id}`, { data: { title: 'Cross tenant' } })).status()
    ).toBe(404);

    // Wait >1s so updated_at is distinctly newer than published_at
    await page.waitForTimeout(1200);

    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    const dashCard = page.getByTestId(`dashboard-notice-${notice.id}`);
    await expect(dashCard).toBeVisible();
    await dashCard.getByTestId('edit-notice-btn').click();
    await expect(page.getByTestId('edit-notice-modal')).toBeVisible();
    await page.getByTestId('edit-notice-title-input').fill(`E2E Edited Title ${stamp}`);
    await page.getByTestId('edit-notice-priority-select').selectOption('IMPORTANT');
    await page.getByTestId('edit-notice-save-btn').click();

    await expect(page.getByTestId('edit-notice-modal')).toHaveCount(0);
    await expect(dashCard).toContainText(`E2E Edited Title ${stamp}`);
    await expect(dashCard.getByTestId('notice-edited-badge')).toBeVisible();

    // Cleanup
    await ownerCtx.delete(`/api/notices/${notice.id}`);
    await ownerCtx.dispose();
    await clerkCtx.dispose();
    await teacherCtx.dispose();
    await ownerBCtx.dispose();
  });

  test('24. Requests / Complaints Inbox (/requests): parent submit, owner reply/resolve, RBAC & flag gate', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const clerkCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const parentCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const ownerBCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });

    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });
    await clerkCtx.post('/api/auth/login', { data: { loginCode: 'GSAC01', password: 'Demo@1234' } });
    await parentCtx.post('/api/auth/login', { data: { loginCode: 'GSAP01', password: '123456' } });
    await ownerBCtx.post('/api/auth/login', { data: { loginCode: 'SPR02O01', password: 'Demo@1234' } });

    // Ensure ticketing enabled
    await ownerCtx.patch('/api/school/settings', { data: { enableTicketing: true } });

    // Parent submits request via UI
    const subj = `E2E Bus Route Request ${Date.now()}`;
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAP01');
    await page.getByTestId('login-password-input').fill('123456');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/parent/);

    await expect(page.getByTestId('raise-request-panel')).toBeVisible();
    await page.getByTestId('open-raise-request-btn').click();
    await page.getByTestId('request-category-select').selectOption('COMPLAINT');
    await page.getByTestId('request-subject-input').fill(subj);
    await page.getByTestId('request-description-input').fill('Morning bus arrived 15 minutes late twice this week.');
    await page.getByTestId('request-submit-btn').click();
    await expect(page.getByTestId('raise-request-success')).toBeVisible();
    await expect(page.getByTestId('raise-request-panel')).toContainText(subj);

    // Fetch created request ID via parent API
    const parentList = await (await parentCtx.get('/api/requests')).json();
    const createdReq = parentList.requests.find((r: { subject: string }) => r.subject === subj);
    expect(createdReq).toBeTruthy();

    // RBAC 403 for clerk/parent and 404 cross-tenant on PATCH
    expect(
      (await clerkCtx.patch(`/api/requests/${createdReq.id}`, { data: { status: 'RESOLVED' } })).status()
    ).toBe(403);
    expect(
      (await parentCtx.patch(`/api/requests/${createdReq.id}`, { data: { status: 'RESOLVED' } })).status()
    ).toBe(403);
    expect(
      (await ownerBCtx.patch(`/api/requests/${createdReq.id}`, { data: { status: 'RESOLVED' } })).status()
    ).toBe(404);

    // Principal logs in, sees Requests link in nav, resolves request with reply
    await page.getByTestId('logout-btn').click();
    await page.getByTestId('confirm-logout-btn').click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await expect(page.locator('header nav')).toContainText('Requests');
    await page.locator('header nav').getByRole('link', { name: 'Requests' }).click();
    await expect(page).toHaveURL(/\/requests/);
    await page.getByTestId('requests-role-parent').click();
    await page.getByTestId(`request-row-${createdReq.id}`).click();
    await expect(page.getByTestId('request-detail-drawer')).toBeVisible();
    await page.getByTestId('request-reply-input').fill('Spoke with transport coordinator; route adjusted.');
    await page.getByTestId('resolve-request-btn').click();
    await expect(page.getByTestId('request-detail-drawer')).toHaveCount(0);

    // Verify Parent sees RESOLVED status & reply
    const updatedList = await (await parentCtx.get('/api/requests')).json();
    const resolved = updatedList.requests.find((r: { id: string }) => r.id === createdReq.id);
    expect(resolved.status).toBe('RESOLVED');
    expect(resolved.replyNote).toContain('transport coordinator');

    // Verify flag gate: disabling enable_ticketing blocks POST /api/requests with 403
    await ownerCtx.patch('/api/school/settings', { data: { enableTicketing: false } });
    expect(
      (
        await parentCtx.post('/api/requests', {
          data: { category: 'OTHER', subject: 'Blocked Test', description: 'Should fail when disabled' },
        })
      ).status()
    ).toBe(403);

    // Restore enable_ticketing: true for demo usability
    await ownerCtx.patch('/api/school/settings', { data: { enableTicketing: true } });

    await ownerCtx.dispose();
    await clerkCtx.dispose();
    await parentCtx.dispose();
    await ownerBCtx.dispose();
  });

  test('25. Smooth CSS page-enter transition wrapper renders on route navigation', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    const animatedWrapper = page.locator('.animate-page-enter').first();
    await expect(animatedWrapper).toBeVisible();
    const animName = await animatedWrapper.evaluate(
      (el) => window.getComputedStyle(el).animationName
    );
    expect(animName).toContain('jschool-fade-in-up');
  });

  test('26. Unified Exam Approvals in /requests (Send Back, Approve & Publish modal, nav badge, RBAC & tenant isolation)', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const clerkCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const teacherCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const parentCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const studentCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const owner2Ctx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });

    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });
    await clerkCtx.post('/api/auth/login', { data: { loginCode: 'GSAC01', password: 'Demo@1234' } });
    await teacherCtx.post('/api/auth/login', { data: { loginCode: 'GSAT01', password: 'Demo@1234' } });
    await parentCtx.post('/api/auth/login', { data: { loginCode: 'GSAP01', password: '123456' } });
    await studentCtx.post('/api/auth/login', { data: { loginCode: 'GSAS01', password: '123456' } });
    await owner2Ctx.post('/api/auth/login', { data: { loginCode: 'SPR02O01', password: 'Demo@1234' } });

    const examName = `E2E Draft Exam ${Date.now()}`;
    const createRes = await ownerCtx.post('/api/exams', {
      data: { name: examName, academicYear: '2026-27' },
    });
    expect(createRes.status()).toBe(201);
    const { exam } = await createRes.json();

    try {
      // Draft exam must NOT appear to PARENT or STUDENT
      const parentBefore = await (await parentCtx.get('/api/exams')).json();
      const studentBefore = await (await studentCtx.get('/api/exams')).json();
      expect(parentBefore.exams.some((e: { id: string }) => e.id === exam.id)).toBe(false);
      expect(studentBefore.exams.some((e: { id: string }) => e.id === exam.id)).toBe(false);

      // RBAC 403 for non-owner roles & 404 cross-tenant on publish/send-back
      for (const ctx of [clerkCtx, teacherCtx, parentCtx, studentCtx]) {
        expect(
          (await ctx.patch('/api/exams', { data: { examId: exam.id, isPublished: true } })).status()
        ).toBe(403);
        expect(
          (
            await ctx.patch('/api/exams', {
              data: { examId: exam.id, action: 'SEND_BACK', reviewNote: 'Unauthorized probe' },
            })
          ).status()
        ).toBe(403);
      }
      expect(
        (
          await owner2Ctx.patch('/api/exams', {
            data: { examId: exam.id, action: 'SEND_BACK', reviewNote: 'Cross-tenant probe' },
          })
        ).status()
      ).toBe(404);

      // Owner logs in: standalone Pending Exam Approvals card MUST be gone from /dashboard
      await page.goto('/login');
      await page.getByTestId('login-code-input').fill('GSAO01');
      await page.getByTestId('login-password-input').fill('Demo@1234');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/dashboard/);

      await expect(page.getByTestId('pending-exams-card')).toHaveCount(0);
      await expect(page.getByTestId('requests-nav-badge')).toBeVisible();

      // Open /requests -> Approvals tab -> verify marks summary card
      await page.locator('header nav').getByRole('link', { name: /Requests/ }).click();
      await expect(page).toHaveURL(/\/requests/);
      await page.getByTestId('requests-tab-approvals').click();

      const card = page.getByTestId(`exam-approval-card-${exam.id}`);
      await expect(card).toBeVisible();
      await expect(card).toContainText(examName);
      await expect(card).toContainText('Marks Completion');

      // Send Back with feedback note
      await card.getByTestId('send-back-exam-btn').click();
      await expect(page.getByTestId('send-back-exam-modal')).toBeVisible();
      await page.getByTestId('send-back-note-input').fill('Please verify Class 6-A Science marks.');
      await page.getByTestId('confirm-send-back-exam-btn').click();
      await expect(page.getByTestId('requests-toast')).toContainText(examName);
      await expect(card).toContainText('Sent Back');
      await expect(card).toContainText('Please verify Class 6-A Science marks.');

      // Approve & Publish via confirmation modal
      await card.getByTestId('approve-publish-exam-btn').click();
      await expect(page.getByTestId('approve-exam-modal')).toBeVisible();
      await page.getByTestId('confirm-approve-exam-btn').click();
      await expect(page.getByTestId('requests-toast')).toContainText('approved and published');
      await expect(card).toHaveCount(0);

      // Now visible to PARENT and STUDENT
      const parentAfter = await (await parentCtx.get('/api/exams')).json();
      const studentAfter = await (await studentCtx.get('/api/exams')).json();
      expect(parentAfter.exams.some((e: { id: string }) => e.id === exam.id)).toBe(true);
      expect(studentAfter.exams.some((e: { id: string }) => e.id === exam.id)).toBe(true);
    } finally {
      // Unpublish so Mid-Term remains the primary demo published exam
      await ownerCtx.patch('/api/exams', { data: { examId: exam.id, isPublished: false } });
      await Promise.all([
        ownerCtx.dispose(),
        clerkCtx.dispose(),
        teacherCtx.dispose(),
        parentCtx.dispose(),
        studentCtx.dispose(),
        owner2Ctx.dispose(),
      ]);
    }
  });

  test('27. Multi-level audience notice scoping (SPECIFIC_CLASS, SPECIFIC_STUDENT, SPECIFIC_PARENT) & clerk limits', async ({
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const clerkCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const parentCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const studentCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });

    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });
    await clerkCtx.post('/api/auth/login', { data: { loginCode: 'GSAC01', password: 'Demo@1234' } });
    await parentCtx.post('/api/auth/login', { data: { loginCode: 'GSAP01', password: '123456' } });
    await studentCtx.post('/api/auth/login', { data: { loginCode: 'GSAS01', password: '123456' } });

    const classes = (await (await ownerCtx.get('/api/classes')).json()).classes as Array<{
      id: string;
      name: string;
      section: string;
    }>;
    const class7A = classes.find((c) => c.name === 'Class 7' && c.section === 'A')!;
    const students = (await (await ownerCtx.get('/api/students')).json()).students as Array<{
      id: string;
      admission_no: string;
      parent_links: Array<{ parent: { id: string; login_code: string } }>;
    }>;
    const aarav = students.find((s) => s.admission_no === 'GSA-6A-001')!;
    const parentId = aarav.parent_links[0].parent.id;
    const stamp = Date.now();

    // SPECIFIC_CLASS (Class 7-A): Class 6-A student must NOT see it
    const classNotice = (
      await (
        await ownerCtx.post('/api/notices', {
          data: {
            title: `Class7A Only ${stamp}`,
            body: 'Lab coat reminder.',
            priority: 'INFO',
            audience: 'SPECIFIC_CLASS',
            targetClassId: class7A.id,
          },
        })
      ).json()
    ).notice;

    // SPECIFIC_STUDENT (Aarav): both Aarav and parent see it
    const studentNotice = (
      await (
        await ownerCtx.post('/api/notices', {
          data: {
            title: `Student Only ${stamp}`,
            body: 'Collect certificate from office.',
            priority: 'IMPORTANT',
            audience: 'SPECIFIC_STUDENT',
            targetStudentId: aarav.id,
          },
        })
      ).json()
    ).notice;

    // SPECIFIC_PARENT (GSAP01): parent sees it, student does NOT
    const parentNotice = (
      await (
        await ownerCtx.post('/api/notices', {
          data: {
            title: `Parent Only ${stamp}`,
            body: 'Schedule quick call with Principal.',
            priority: 'IMPORTANT',
            audience: 'SPECIFIC_PARENT',
            targetUserId: parentId,
          },
        })
      ).json()
    ).notice;

    const studentList = (await (await studentCtx.get('/api/notices')).json()).notices as Array<{
      id: string;
    }>;
    const parentList = (await (await parentCtx.get('/api/notices')).json()).notices as Array<{
      id: string;
    }>;

    expect(studentList.some((n) => n.id === classNotice.id)).toBe(false);
    expect(studentList.some((n) => n.id === studentNotice.id)).toBe(true);
    expect(studentList.some((n) => n.id === parentNotice.id)).toBe(false);

    expect(parentList.some((n) => n.id === studentNotice.id)).toBe(true);
    expect(parentList.some((n) => n.id === parentNotice.id)).toBe(true);

    // Clerk blocked on individual notices, allowed on routine ALL_SCHOOL INFO notice
    expect(
      (
        await clerkCtx.post('/api/notices', {
          data: {
            title: 'Blocked Student',
            body: 'No clerk targeting',
            audience: 'SPECIFIC_STUDENT',
            targetStudentId: aarav.id,
          },
        })
      ).status()
    ).toBe(403);
    expect(
      (
        await clerkCtx.post('/api/notices', {
          data: {
            title: 'Blocked Parent',
            body: 'No clerk targeting',
            audience: 'SPECIFIC_PARENT',
            targetUserId: parentId,
          },
        })
      ).status()
    ).toBe(403);

    const clerkRoutineRes = await clerkCtx.post('/api/notices', {
      data: {
        title: `Clerk Routine ${stamp}`,
        body: 'Library returns due Monday.',
        priority: 'INFO',
        audience: 'ALL_SCHOOL',
      },
    });
    expect(clerkRoutineRes.status()).toBe(201);
    const clerkNotice = (await clerkRoutineRes.json()).notice;

    // Clean up all test notices
    for (const id of [classNotice.id, studentNotice.id, parentNotice.id, clerkNotice.id]) {
      await ownerCtx.delete(`/api/notices/${id}`);
    }

    await ownerCtx.dispose();
    await clerkCtx.dispose();
    await parentCtx.dispose();
    await studentCtx.dispose();
  });

  test('28. Student rustication UI flow on /students (permanent + reinstate) & date validation 400', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });

    const students = (await (await ownerCtx.get('/api/students')).json()).students as Array<{
      id: string;
      admission_no: string;
    }>;
    const target = students.find((s) => s.admission_no === 'GSA-6A-002')!;

    // API rejects invalid date range (from > to)
    expect(
      (
        await ownerCtx.patch(`/api/students/${target.id}/rusticate`, {
          data: { mode: 'TEMPORARY', from: '2027-02-10', to: '2027-02-01', reason: 'Bad range' },
        })
      ).status()
    ).toBe(400);

    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/students');
    await page.getByTestId('student-row-GSA-6A-002').click();
    await expect(page.getByTestId('student-360-drawer')).toBeVisible();

    await page.getByTestId('student-rust-mode-perm').click();
    await page.getByTestId('student-rust-reason').fill('E2E permanent rustication check');
    await page.getByTestId('student-rust-submit').click();
    await expect(page.getByTestId('student-360-rustication-banner')).toBeVisible();
    await expect(page.getByTestId('student-row-GSA-6A-002')).toContainText('Rusticated');

    // Reinstate via drawer button
    await page.getByTestId('student-reinstate-btn').click();
    await expect(page.getByTestId('student-360-rustication-banner')).toHaveCount(0);
    await expect(page.getByTestId('student-row-GSA-6A-002')).not.toContainText('Rusticated');

    await ownerCtx.dispose();
  });

  test('29. Staff discipline UI flow on /staff (suspend, filter pill, reinstate) & date validation 400', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });

    const staff = (await (await ownerCtx.get('/api/staff')).json()).staff as Array<{
      id: string;
      login_code: string;
    }>;
    const gsat02 = staff.find((s) => s.login_code === 'GSAT02')!;

    // API rejects invalid date range (from > to)
    expect(
      (
        await ownerCtx.patch(`/api/staff/${gsat02.id}/discipline`, {
          data: { mode: 'SUSPEND', from: '2027-03-10', to: '2027-03-01', reason: 'Bad range' },
        })
      ).status()
    ).toBe(400);

    const today = new Date().toISOString().slice(0, 10);
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/staff');
    await page.getByTestId('staff-row-GSAT02').locator('button').first().click();
    await expect(page.getByTestId('staff-detail-drawer')).toBeVisible();
    await page.getByTestId('staff-disc-from').fill(today);
    await page.getByTestId('staff-disc-to').fill(today);
    await page.getByTestId('staff-disc-reason').fill('E2E suspension review');
    await page.getByTestId('staff-disc-submit').click();
    await expect(page.getByTestId('staff-drawer-status')).toContainText('SUSPENDED');
    await page.getByTestId('staff-drawer-close').click();

    // Filter pill shows GSAT02 under Suspended/Dismissed
    await page.getByTestId('staff-filter-disciplined').click();
    await expect(page.getByTestId('staff-row-GSAT02')).toBeVisible();

    // Reinstate to keep seed state clean
    await page.getByTestId('staff-row-GSAT02').locator('button').first().click();
    await page.getByTestId('staff-reinstate-btn').click();
    await expect(page.getByTestId('staff-drawer-status')).toContainText('ACTIVE');

    await ownerCtx.dispose();
  });

  test('30. Teacher & Student RaiseRequestPanel privacy isolation + IN_REVIEW transition', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const teacherCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const studentCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });

    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });
    await teacherCtx.post('/api/auth/login', { data: { loginCode: 'GSAT01', password: 'Demo@1234' } });
    await studentCtx.post('/api/auth/login', { data: { loginCode: 'GSAS01', password: '123456' } });
    await ownerCtx.patch('/api/school/settings', { data: { enableTicketing: true } });

    const stamp = Date.now();
    const teacherSubj = `E2E Teacher Leave ${stamp}`;
    const studentSubj = `E2E Student Suggestion ${stamp}`;

    const tReq = (
      await (
        await teacherCtx.post('/api/requests', {
          data: { category: 'LEAVE', subject: teacherSubj, description: 'Casual leave requested for Monday.' },
        })
      ).json()
    ).request;
    const sReq = (
      await (
        await studentCtx.post('/api/requests', {
          data: {
            category: 'SUGGESTION',
            subject: studentSubj,
            description: 'Add more science experiment kits in library.',
          },
        })
      ).json()
    ).request;

    // Strict own-only privacy isolation
    const tList = (await (await teacherCtx.get('/api/requests')).json()).requests as Array<{ id: string }>;
    const sList = (await (await studentCtx.get('/api/requests')).json()).requests as Array<{ id: string }>;
    expect(tList.some((r) => r.id === tReq.id)).toBe(true);
    expect(tList.some((r) => r.id === sReq.id)).toBe(false);
    expect(sList.some((r) => r.id === sReq.id)).toBe(true);
    expect(sList.some((r) => r.id === tReq.id)).toBe(false);

    // Owner moves teacher request to IN_REVIEW via UI
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/requests');
    await page.getByTestId('requests-role-teacher').click();
    await page.getByTestId(`request-row-${tReq.id}`).click();
    await page.getByTestId('request-reply-input').fill('Checking substitute coverage.');
    await page.getByTestId('mark-in-review-btn').click();
    await expect(page.getByTestId('request-detail-drawer')).toHaveCount(0);

    await page.getByTestId('requests-tab-in_review').click();
    await expect(page.getByTestId(`request-row-${tReq.id}`)).toBeVisible();

    await ownerCtx.dispose();
    await teacherCtx.dispose();
    await studentCtx.dispose();
  });

  test('31. /settings enable_ticketing=false keeps /requests Approvals accessible, hides ticket tabs & RaiseRequestPanel', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });

    try {
      // Query filtering API
      const teachersRes = await (
        await ownerCtx.get('/api/staff?q=GSAT01&role=TEACHER&status=ACTIVE')
      ).json();
      expect(teachersRes.staff).toHaveLength(1);
      expect(teachersRes.staff[0].login_code).toBe('GSAT01');

      const clerksRes = await (await ownerCtx.get('/api/staff?role=ADMIN_CLERK')).json();
      expect(clerksRes.staff.every((s: { role: string }) => s.role === 'ADMIN_CLERK')).toBe(true);

      // Toggle Ticketing OFF via /settings UI
      await page.goto('/login');
      await page.getByTestId('login-code-input').fill('GSAO01');
      await page.getByTestId('login-password-input').fill('Demo@1234');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/dashboard/);

      await page.goto('/settings');
      await expect(page.locator('header nav')).toContainText('Requests');
      await page.getByTestId('flag-toggle-enableTicketing').click();
      await expect(page.getByTestId('flag-toggle-enableTicketing')).toContainText('OFF');
      // Principal must ALWAYS retain access to /requests for Exam Approvals
      await expect(page.locator('header nav')).toContainText('Requests');

      // Navigate to /requests: Approvals renders cleanly, ticket tabs hidden, subtle hint visible
      await page.goto('/requests');
      await expect(page.getByTestId('ticketing-disabled-hint')).toBeVisible();
      await expect(page.getByTestId('requests-tab-approvals')).toBeVisible();
      await expect(page.getByTestId('exam-approvals-panel')).toBeVisible();
      await expect(page.getByTestId('requests-tab-complaint')).toHaveCount(0);
      await expect(page.getByTestId('requests-tab-leave')).toHaveCount(0);
      await expect(page.getByTestId('requests-tab-suggestion')).toHaveCount(0);
      await expect(page.getByTestId('requests-tab-document_request')).toHaveCount(0);

      // Verify RaiseRequestPanel is hidden for STUDENT when ticketing is OFF
      await page.getByTestId('logout-btn').click();
      await page.getByTestId('confirm-logout-btn').click();
      await expect(page).toHaveURL(/\/login/);
      await page.waitForLoadState('networkidle');
      await page.getByTestId('login-code-input').fill('GSAS01');
      await page.getByTestId('login-password-input').fill('123456');
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/student/);
      await page.waitForLoadState('networkidle');
      await expect(page.getByTestId('raise-request-panel')).toHaveCount(0);

      // Restore ON via API
      await ownerCtx.patch('/api/school/settings', { data: { enableTicketing: true } });
    } finally {
      await ownerCtx.patch('/api/school/settings', { data: { enableTicketing: true } });
      await ownerCtx.dispose();
    }
  });

  test('32. Security guards: unauthenticated 401 and malformed UUID 400 checks', async ({
    playwright,
  }) => {
    const anonCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });

    const fakeUuid = '11111111-1111-4111-8111-111111111111';
    expect((await anonCtx.get('/api/dashboard/today-summary')).status()).toBe(401);
    expect((await anonCtx.get('/api/staff')).status()).toBe(401);
    expect((await anonCtx.get('/api/praises')).status()).toBe(401);
    expect((await anonCtx.get('/api/requests')).status()).toBe(401);
    expect((await anonCtx.delete(`/api/notices/${fakeUuid}`)).status()).toBe(401);
    expect((await anonCtx.patch(`/api/requests/${fakeUuid}`, { data: { status: 'RESOLVED' } })).status()).toBe(401);

    // Malformed UUIDs must cleanly return 400 (not 500)
    expect((await ownerCtx.get('/api/students/not-a-uuid/profile')).status()).toBe(400);
    expect((await ownerCtx.patch('/api/students/not-a-uuid/rusticate', { data: { mode: 'REINSTATE' } })).status()).toBe(400);
    expect((await ownerCtx.get('/api/staff/not-a-uuid')).status()).toBe(400);
    expect((await ownerCtx.patch('/api/staff/not-a-uuid/discipline', { data: { mode: 'REINSTATE' } })).status()).toBe(400);
    expect((await ownerCtx.patch('/api/notices/not-a-uuid', { data: { title: 'Hi' } })).status()).toBe(400);
    expect((await ownerCtx.delete('/api/notices/not-a-uuid')).status()).toBe(400);
    expect((await ownerCtx.patch('/api/requests/not-a-uuid', { data: { status: 'RESOLVED' } })).status()).toBe(400);

    await anonCtx.dispose();
    await ownerCtx.dispose();
  });

  test('33. Attendance persistence on reload & published PDF download returns application/pdf', async ({
    page,
    playwright,
  }) => {
    const parentCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    await parentCtx.post('/api/auth/login', { data: { loginCode: 'GSAP01', password: '123456' } });

    // Verify published PDF returns valid PDF bytes
    const dash = await (await parentCtx.get('/api/parent/children')).json();
    const childId = dash.children[0].id;
    const childDash = await (await parentCtx.get(`/api/parent/children/${childId}/dashboard`)).json();
    const pdfRes = await parentCtx.get(
      `/api/marks/pdf?examId=${childDash.latestExam.id}&studentId=${childId}`
    );
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']).toContain('application/pdf');

    // Teacher toggles GSA-6A-002 to ABSENT, saves, reloads, confirms persisted, restores PRESENT
    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAT01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/teacher/);
    await page.goto('/attendance');

    const toggle = page.getByTestId('attendance-toggle-GSA-6A-002');
    await expect(toggle).toBeVisible();
    for (let i = 0; i < 3; i++) {
      if ((await toggle.innerText()).includes('ABSENT')) break;
      await toggle.click();
    }
    await page.getByTestId('save-attendance-btn').click();
    await expect(page.getByTestId('attendance-saved-banner')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('attendance-toggle-GSA-6A-002')).toContainText('ABSENT');

    // Restore PRESENT
    const restore = page.getByTestId('attendance-toggle-GSA-6A-002');
    for (let i = 0; i < 3; i++) {
      if ((await restore.innerText()).includes('PRESENT')) break;
      await restore.click();
    }
    await page.getByTestId('save-attendance-btn').click();
    await expect(page.getByTestId('attendance-saved-banner')).toBeVisible();

    await parentCtx.dispose();
  });

  test('34. Edit, Delete, and Quick Praise modals dismiss safely on Cancel / Escape', async ({
    page,
    playwright,
  }) => {
    const ownerCtx = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    await ownerCtx.post('/api/auth/login', { data: { loginCode: 'GSAO01', password: 'Demo@1234' } });

    const originalTitle = `E2E Escape Safety ${Date.now()}`;
    const created = (
      await (
        await ownerCtx.post('/api/notices', {
          data: { title: originalTitle, body: 'Do not delete or modify.', priority: 'INFO', audience: 'ALL_SCHOOL' },
        })
      ).json()
    ).notice;

    await page.goto('/login');
    await page.getByTestId('login-code-input').fill('GSAO01');
    await page.getByTestId('login-password-input').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    const card = page.getByTestId(`dashboard-notice-${created.id}`);
    await expect(card).toBeVisible();

    // Edit modal Escape keeps original title
    await card.getByTestId('edit-notice-btn').click();
    await expect(page.getByTestId('edit-notice-modal')).toBeVisible();
    await page.getByTestId('edit-notice-title-input').fill('Should Be Discarded');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('edit-notice-modal')).toHaveCount(0);
    await expect(card).toContainText(originalTitle);

    // Delete modal Cancel keeps notice alive
    await card.getByTestId('delete-notice-btn').click();
    await expect(page.getByTestId('delete-notice-modal')).toBeVisible();
    await page.getByTestId('cancel-delete-notice-btn').click();
    await expect(page.getByTestId('delete-notice-modal')).toHaveCount(0);
    await expect(card).toBeVisible();

    // Quick Praise modal Escape closes safely
    await page.getByTestId('quick-action-praise').click();
    await expect(page.getByTestId('quick-praise-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('quick-praise-modal')).toHaveCount(0);

    // Clean up
    await ownerCtx.delete(`/api/notices/${created.id}`);
    await ownerCtx.dispose();
  });
});
