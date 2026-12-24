/** Whether the same request may work in a moment: no answer, a busy or a broken server. */
export const isTransient = (err: any): boolean => {
  // The API client turns a reply with a reason into an Error with `status`.
  const code = err?.response?.status ?? err?.status;
  return code == null || code >= 500 || code === 408 || code === 429;
};
