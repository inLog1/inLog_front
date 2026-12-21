export const DEMO_FIXTURE_PASSWORD = 'InlogDemo2026!'

export type DemoUserStatus = 'active' | 'blocked'

export type DemoUserRow = {
  id: string
  fullName: string
  status: DemoUserStatus
  roleKey: string
  login: string
  password: string | null
}

export const DEMO_INSTALLATION_USERS: readonly DemoUserRow[] = [
  { id: 'owner', fullName: 'Алина Сергеевна Власова', status: 'active', roleKey: 'demo-users.roles.owner', login: 'owner@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'admin-a', fullName: 'Борис Ильич Лебедев', status: 'active', roleKey: 'demo-users.roles.admin-a', login: 'admin.a@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'employee-a', fullName: 'Кира Олеговна Соколова', status: 'active', roleKey: 'demo-users.roles.employee-a', login: 'employee.a@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'employee-b', fullName: 'Глеб Павлович Морозов', status: 'active', roleKey: 'demo-users.roles.employee-b', login: 'employee.b@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'customer', fullName: 'Нина Андреевна Орлова', status: 'active', roleKey: 'demo-users.roles.customer', login: 'customer@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'pending', fullName: 'Павел Романович Ершов', status: 'active', roleKey: 'demo-users.roles.pending', login: 'pending@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'project-only', fullName: 'Марк Викторович Белов', status: 'active', roleKey: 'demo-users.roles.project-only', login: 'project.only@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'constructor-reader', fullName: 'Вера Игоревна Крылова', status: 'active', roleKey: 'demo-users.roles.constructor-reader', login: 'constructor.reader@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'forms-switch', fullName: 'Ирина Павловна Седова', status: 'active', roleKey: 'demo-users.roles.forms-switch', login: 'forms.switch@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'skoltech-admin', fullName: 'Павел Гришин', status: 'active', roleKey: 'demo-users.roles.skoltech-admin', login: 'skoltech.admin@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'skoltech-lab', fullName: 'Александр Борисов', status: 'active', roleKey: 'demo-users.roles.skoltech-lab', login: 'skoltech.lab@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'ntc-tmk-admin', fullName: 'Радмир Мухамеджанов', status: 'active', roleKey: 'demo-users.roles.ntc-tmk-admin', login: 'ntc.tmk.admin@example.test', password: DEMO_FIXTURE_PASSWORD },
  { id: 'ntc-tmk-lab', fullName: 'Игорь Сергеевич Данилов', status: 'active', roleKey: 'demo-users.roles.ntc-tmk-lab', login: 'ntc.tmk.lab@example.test', password: DEMO_FIXTURE_PASSWORD },
]

export function canQuickLogin(user: DemoUserRow) {
  return user.status === 'active' && Boolean(user.password)
}

export const PERSONAL_INSTALLATION_USERS: readonly DemoUserRow[] = [
  { id: 'resident-kuznetsov', fullName: 'Андрей Кириллович Кузнецов', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.kuznetsov@example.test', password: null },
  { id: 'resident-morozova', fullName: 'Арина Михайловна Морозова', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.morozova@example.test', password: null },
  { id: 'resident-sidorov', fullName: 'Кирилл Олегович Сидоров', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.sidorov@example.test', password: null },
  { id: 'resident-volkova', fullName: 'Мария Андреевна Волкова', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.volkova@example.test', password: null },
  { id: 'resident-ershova', fullName: 'Полина Сергеевна Ершова', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.ershova@example.test', password: null },
  { id: 'resident-belov', fullName: 'Даниил Игоревич Белов', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.belov@example.test', password: null },
  { id: 'resident-sorokina', fullName: 'Елена Викторовна Сорокина', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.sorokina@example.test', password: null },
  { id: 'resident-novikov', fullName: 'Павел Алексеевич Новиков', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.novikov@example.test', password: null },
  { id: 'resident-frolova', fullName: 'Ольга Дмитриевна Фролова', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.frolova@example.test', password: null },
  { id: 'resident-gromov', fullName: 'Илья Николаевич Громов', status: 'active', roleKey: 'demo-users.roles.none', login: 'resident.gromov@example.test', password: null },
]
