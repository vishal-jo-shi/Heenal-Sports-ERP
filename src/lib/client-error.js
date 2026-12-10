export async function errorFromResponse(response, fallback) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const serverMessage = typeof payload?.error === "string" ? payload.error.trim() : "";
  const statusMessages = {
    400: "The request was not accepted. Check the entered details and try again.",
    401: "Your sign-in session has expired. Please sign in again.",
    403: "You do not have permission to perform this action.",
    404: "The requested information could not be found.",
    409: "This change conflicts with an existing record.",
    429: "Too many requests were sent. Wait a moment and try again.",
    500: "The server encountered an unexpected problem. No changes may have been saved.",
    502: "The server could not reach an upstream service. Try again.",
    503: "The service is temporarily unavailable. Please try again.",
    504: "The server took too long to respond. Please try again."
  };
  const error = new Error(serverMessage || statusMessages[response.status] || fallback);
  error.status = response.status;
  error.code = typeof payload?.code === "string" ? payload.code : "";
  error.retryable = payload?.retryable === true || [408, 429, 502, 503, 504].includes(response.status);
  return error;
}

export function messageForClientFailure(error, fallback) {
  const message = String(error?.message || "");
  if (message === "Failed to fetch" || /network|load failed|failed to fetch/i.test(message)) {
    return "The app server could not be reached. Check your connection, then try again.";
  }
  return message || fallback;
}
