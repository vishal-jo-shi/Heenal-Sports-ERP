import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import {
  getAuthCookieOptions,
  getSupabaseConfig
} from "@/lib/supabase/config";

function copyAuthResponseHeaders(source, target) {
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(header);
    if (value) target.headers.set(header, value);
  }
}

function copyAuthCookies(source, target) {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
  copyAuthResponseHeaders(source, target);
}

function clearAuthCookies(request, response) {
  for (const cookie of request.cookies.getAll()) {
    const isSupabaseAuthCookie =
      cookie.name.startsWith("sb-") &&
      (cookie.name.includes("-auth-token") || cookie.name.includes("code-verifier"));
    if (!isSupabaseAuthCookie) continue;
    response.cookies.set(cookie.name, "", {
      ...getAuthCookieOptions(),
      maxAge: 0
    });
  }
}

function unauthorizedResponse(request, response) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return copyAuthCookies(response, NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    ));
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return copyAuthCookies(response, NextResponse.redirect(loginUrl));
}

export async function proxy(request) {
  const isLoginRoute = request.nextUrl.pathname === "/login";
  const response = NextResponse.next({ request });
  const isPasswordFlowRoute = request.nextUrl.pathname === "/forgot-password" ||
    request.nextUrl.pathname === "/reset-password";
  if (request.nextUrl.pathname === "/api/auth/login" ||
      request.nextUrl.pathname === "/api/auth/logout" ||
      request.nextUrl.pathname === "/api/auth/request-password-reset" ||
      request.nextUrl.pathname === "/api/auth/update-password" ||
      request.nextUrl.pathname === "/auth/callback" ||
      isPasswordFlowRoute ||
      isLoginRoute) {
    return response;
  }

  let config;
  try {
    config = getSupabaseConfig();
  } catch (error) {
    console.error("Authentication configuration error:", error.message);
    if (isLoginRoute) return response;
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const supabase = createServerClient(config.url, config.publishableKey, {
    cookieOptions: getAuthCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      }
    }
  });

  let data;
  let error;
  try {
    ({ data, error } = await supabase.auth.getClaims());
  } catch (sessionError) {
    error = sessionError;
  }
  if (error || !data?.claims?.email) {
    if (error) {
      console.error("Auth session check failed:", error.message || error);
    }
    clearAuthCookies(request, response);
    return unauthorizedResponse(request, response);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"
  ]
};
