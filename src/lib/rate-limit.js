// Simple in-memory rate limiter for auth endpoints
const ipRequests = new Map();

export function rateLimit({ windowMs = 15 * 60 * 1000, maxRequests = 10 } = {}) {
  return async (request) => {
    const ip = request.headers.get('x-forwarded-for') || 
               request.headers.get('x-real-ip') || 
               'unknown';
    const key = `${ip}:${request.nextUrl.pathname}`;
    const now = Date.now();
    
    const record = ipRequests.get(key) || { count: 0, resetTime: now + windowMs };
    
    if (now > record.resetTime) {
      record.count = 0;
      record.resetTime = now + windowMs;
    }
    
    record.count++;
    ipRequests.set(key, record);
    
    if (record.count > maxRequests) {
      return { 
        limited: true, 
        retryAfter: Math.ceil((record.resetTime - now) / 1000),
        headers: {
          'X-RateLimit-Limit': maxRequests.toString(),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': Math.ceil(record.resetTime / 1000).toString(),
        }
      };
    }
    
    return { 
      limited: false, 
      headers: {
        'X-RateLimit-Limit': maxRequests.toString(),
        'X-RateLimit-Remaining': (maxRequests - record.count).toString(),
        'X-RateLimit-Reset': Math.ceil(record.resetTime / 1000).toString(),
      }
    };
  };
}

// Cleanup old entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of ipRequests.entries()) {
    if (now > record.resetTime) {
      ipRequests.delete(key);
    }
  }
}, 5 * 60 * 1000); // Clean every 5 minutes

export const authRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, maxRequests: 10 });
export const apiRateLimit = rateLimit({ windowMs: 60 * 1000, maxRequests: 100 });