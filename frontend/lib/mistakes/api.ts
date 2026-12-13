import { apiRequest } from "@/lib/api/client";
import type { CheckAllowance, CheckDetail, CheckList, NewCheck } from "./types";

const check = (id: string) => `/mistakes/checks/${encodeURIComponent(id)}`;

export const mistakesApi = {
  allowance: () => apiRequest<CheckAllowance>("/mistakes/allowance"),
  list: (page = 1, page_size = 12) => apiRequest<CheckList>("/mistakes/checks", { query: { page, page_size } }),
  get: (id: string) => apiRequest<CheckDetail>(check(id)),
  create: ({ files, subject, classLevel, note, language }: NewCheck) => {
    const form = new FormData();
    files.forEach((file) => form.append("files", file, file.name));
    if (subject) form.append("subject", subject);
    if (classLevel) form.append("class_level", String(classLevel));
    if (note?.trim()) form.append("note", note.trim());
    form.append("language", language);
    return apiRequest<CheckDetail>("/mistakes/checks", { body: form });
  },
  page: (id: string, page: number) => apiRequest<{ page: number; data_url: string }>(`${check(id)}/pages/${page}`),
  retry: (id: string) => apiRequest<CheckDetail>(`${check(id)}/retry`, { method: "POST" }),
  dispute: (id: string, findingId: string, disputed: boolean) =>
    apiRequest<CheckDetail>(`${check(id)}/findings/${encodeURIComponent(findingId)}/feedback`, { body: { disputed } }),
  remove: (id: string) => apiRequest<void>(check(id), { method: "DELETE" }),
};
