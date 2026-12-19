import { platformApi } from '../../../shared/api/platformApi'
import type { LabRequest, LabSave, LabSettings, LabWorkspace } from './lab-request'

export const labRequestApi = platformApi.injectEndpoints({ endpoints: build => ({
  labAvailability: build.query<{enabled: boolean}, number>({ query: id => `lab-requests/${id}/availability/` }),
  labWorkspace: build.query<LabWorkspace, number>({ query: id => `lab-requests/${id}/`, providesTags: ['Requests','Samples'], keepUnusedDataFor: 0 }),
  saveLabSettings: build.mutation<LabSettings, { organizationId: number; settings: LabSettings }>({ query: ({ organizationId, settings }) => ({ url: `lab-requests/${organizationId}/settings/`, method: 'PUT', body: { settings } }), invalidatesTags: ['Requests'] }),
  saveLabRequest: build.mutation<LabRequest, { organizationId: number; command: LabSave }>({ query: ({ organizationId, command }) => ({ url: `lab-requests/${organizationId}/`, method: 'POST', body: command }), invalidatesTags: ['Requests'] }),
}) })
export const { useLabAvailabilityQuery, useLabWorkspaceQuery, useSaveLabSettingsMutation, useSaveLabRequestMutation } = labRequestApi
