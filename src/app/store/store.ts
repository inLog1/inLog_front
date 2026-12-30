import { configureStore } from '@reduxjs/toolkit'
import { sessionReducer } from '../../entities/session'
import { authApi } from '../../features/auth/model/authSlice'
import { userApi } from '../../entities/user/model/userSlice'
import { organizationApi } from '../../entities/organization/model/organizationSlice'
import { projectApi } from '../../entities/project/model/projectSlice'
import { taskApi } from '../../entities/task/model/taskSlice'
import { adminApi } from '../../entities/admin/model/adminSlice'
import { platformAdminApi } from '../../entities/platform-admin/model/platformAdminSlice'
import { notificationApi } from '../../entities/notification/model/notificationSlice'
import { platformApi } from '../../shared/api/platformApi'
import { subscribeDirectoryQueryAccessDenied } from '../../entities/personnel/model/directory-query'
import { markSampleDirectoryUnavailable } from '../../entities/sample/model/catalog-fields'
import '../../entities/access/model/accessApi'
import '../../entities/personnel/model/personnelApi'
import '../../entities/request/model/requestApi'
import '../../entities/sample/model/sampleApi'

subscribeDirectoryQueryAccessDenied(({ directoryId, organizationId }) => {
  markSampleDirectoryUnavailable(directoryId, organizationId)
})

export const store = configureStore({
  reducer: {
    session: sessionReducer,
    [authApi.reducerPath]: authApi.reducer,
    [userApi.reducerPath]: userApi.reducer,
    [organizationApi.reducerPath]: organizationApi.reducer,
    [projectApi.reducerPath]: projectApi.reducer,
    [taskApi.reducerPath]: taskApi.reducer,
    [adminApi.reducerPath]: adminApi.reducer,
    [platformAdminApi.reducerPath]: platformAdminApi.reducer,
    [notificationApi.reducerPath]: notificationApi.reducer,
    [platformApi.reducerPath]: platformApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(
      authApi.middleware,
      userApi.middleware,
      organizationApi.middleware,
      projectApi.middleware,
      taskApi.middleware,
      adminApi.middleware,
      platformAdminApi.middleware,
      notificationApi.middleware,
      platformApi.middleware,
    ),
})

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
