import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { appsApi } from '../../api/endpoints.js';

/** Everything here only fetches. Pages, menus and blocks are resolved and cached by the server (ETag → 304 on a repeat visit). */
export const useAppMeta = () => useQuery({ queryKey: ['apps-meta'], queryFn: appsApi.meta, staleTime: Infinity });
export const useApps = () => useQuery({ queryKey: ['apps'], queryFn: appsApi.list, staleTime: 60_000 });
export const useApp = (key) => useQuery({ queryKey: ['app', key], queryFn: () => appsApi.app(key), enabled: Boolean(key), staleTime: 60_000 });
export const usePage = (routeId, tab) => useQuery({ queryKey: ['page', routeId, tab ?? null], queryFn: () => appsApi.page(routeId, tab), enabled: Boolean(routeId), staleTime: 60_000, placeholderData: keepPreviousData });
/** The record a popup page was opened for (null on ordinary pages). Blocks inside the popup receive it automatically. */
export const RecordContext = createContext({ recordId: null });
export function useBlockData(blockId, params) {
  const { recordId } = useContext(RecordContext);
  const p = recordId ? { ...params, recordId } : params;
  return useQuery({ queryKey: ['block-data', blockId, p], queryFn: () => appsApi.data(blockId, p), placeholderData: keepPreviousData, staleTime: 30_000 });
}

/** A Studio edit: run the request, then refresh whatever the server changed. */
export function useStudioAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fn) => fn(),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['page'] }), qc.invalidateQueries({ queryKey: ['app'] }), qc.invalidateQueries({ queryKey: ['apps'] }), qc.invalidateQueries({ queryKey: ['block-data'] })]),
  });
}

export const StudioContext = createContext({ studio: false, run: async () => {}, tabId: null, meta: null, startBlockDrag: null, dragBlockId: null, frame: null, focusRelated: () => {} });
export const useStudio = () => useContext(StudioContext);
