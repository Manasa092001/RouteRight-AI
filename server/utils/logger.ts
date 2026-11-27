/**
 * Purpose: Structured, privacy-safe server logger for RouteRight AI.
 * Use cases: Records function invocations, sanitized parameters, Gemini model
 * configuration, and execution outcomes while automatically stripping API keys,
 * passwords, raw image data, and oversized base64 strings.
 */

const SENSITIVE_KEY_PATTERN =
  /(api[_-]?key|token|secret|password|authorization|cookie|dataurl|base64|rawimage|inlineData|data)/i;

/**
 * Recursively redacts sensitive keys and long base64/image payloads before logging.
 */
export function sanitizeLogPayload(input: unknown, depth = 0): unknown {
  if (depth > 4) {
    return '[MaxDepth]';
  }
  if (input === null || input === undefined) {
    return input;
  }
  if (typeof input === 'string') {
    if (input.startsWith('data:image/') || input.length > 300) {
      return `[RedactedString len=${input.length}]`;
    }
    return input;
  }
  if (typeof input === 'number' || typeof input === 'boolean') {
    return input;
  }
  if (Array.isArray(input)) {
    return input.slice(0, 12).map((item) => sanitizeLogPayload(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeLogPayload(value, depth + 1);
      }
    }
    return out;
  }
  return String(input);
}

/**
 * Writes a structured INFO log entry with timestamp, function name, and sanitized details.
 */
export function logInfo(functionName: string, message: string, details?: Record<string, unknown>): void {
  const entry = {
    level: 'INFO',
    timestamp: new Date().toISOString(),
    fn: functionName,
    message,
    ...(details ? { details: sanitizeLogPayload(details) } : {}),
  };
  console.log(JSON.stringify(entry));
}

/**
 * Writes a structured WARN log entry for non-fatal operational conditions.
 */
export function logWarn(functionName: string, message: string, details?: Record<string, unknown>): void {
  const entry = {
    level: 'WARN',
    timestamp: new Date().toISOString(),
    fn: functionName,
    message,
    ...(details ? { details: sanitizeLogPayload(details) } : {}),
  };
  console.warn(JSON.stringify(entry));
}

/**
 * Writes a structured ERROR log entry without leaking raw credentials or image payloads.
 */
export function logError(functionName: string, message: string, details?: Record<string, unknown>): void {
  const entry = {
    level: 'ERROR',
    timestamp: new Date().toISOString(),
    fn: functionName,
    message,
    ...(details ? { details: sanitizeLogPayload(details) } : {}),
  };
  console.error(JSON.stringify(entry));
}
