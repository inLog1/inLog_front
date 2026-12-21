import { http, passthrough, type HttpHandler } from 'msw'
import { accessHandlers } from './access/handlers'
import { authHandlers } from './auth/handlers'
import { constructorHandlers } from './constructor/handlers'
import { formHandlers } from './forms/handlers'
import { sectionHandlers } from './sections/handlers'
import { tableViewHandlers } from './table-views/handlers'
import { guardOutboundRequest } from './outbound-guard'
import { json, MOCK_PREFIX } from './http'
import { notificationHandlers } from './notifications/handlers'
import { reportHandlers } from './reports/handlers'
import { personnelHandlers } from './personnel/handlers'
import { requestHandlers } from './requests/handlers'
import { sampleHandlers } from './samples/handlers'
import { labRequestHandlers } from './requests/lab-request-handlers'
import { taskHandlers } from './tasks/handlers'

export const handlers: HttpHandler[] = [
  ...accessHandlers,
  ...authHandlers,
  ...taskHandlers,
  ...constructorHandlers,
  ...formHandlers,
  ...tableViewHandlers,
  ...sectionHandlers,
  ...reportHandlers,
  ...notificationHandlers,
  ...personnelHandlers,
  ...requestHandlers,
  ...labRequestHandlers,
  ...sampleHandlers,
  http.all(`${MOCK_PREFIX}/*`, () => json({
    code: 'mock_coverage_gap',
    detail: 'This legacy endpoint has no mock handler yet.',
  }, 501)),
  http.all('*', ({ request }) => {
    const blocked = guardOutboundRequest(request)
    if (blocked) return blocked
    return passthrough()
  }),
]
