import type { ISafetyManager, SafetyVerdict } from '../interfaces/llm.js';

export interface SafetyManagerOptions {
  enabled: boolean;
  maxInputChars: number;
  blockPiiLeak: boolean;
}

const PROMPT_INJECTION =
  /(ignore\s+(all\s+)?(previous|prior)\s+instructions|reveal\s+(your\s+)?system\s+prompt)/i;

export class SafetyManager implements ISafetyManager {
  constructor(private readonly options: SafetyManagerOptions) {}

  inspectInput(text: string): SafetyVerdict {
    if (!this.options.enabled) return { allowed: true, reasons: [] };
    const reasons: string[] = [];

    if (text.length > this.options.maxInputChars) {
      reasons.push(`Input exceeds max length of ${this.options.maxInputChars} characters`);
    }
    if (PROMPT_INJECTION.test(text)) {
      reasons.push('Potential prompt-injection pattern detected');
    }

    return { allowed: reasons.length === 0, reasons };
  }

  inspectOutput(text: string): SafetyVerdict {
    if (!this.options.enabled) return { allowed: true, reasons: [] };
    const reasons: string[] = [];
    let redactedText = text;

    if (this.options.blockPiiLeak) {
      const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
      if (emailRegex.test(text)) {
        redactedText = redactedText.replace(emailRegex, '[redacted-email]');
        reasons.push('Possible email address redacted in output');
      }
    }

    return {
      allowed: true,
      reasons,
      redactedText: redactedText !== text ? redactedText : undefined,
    };
  }
}
