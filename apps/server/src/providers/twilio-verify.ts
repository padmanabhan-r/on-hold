// Twilio Verify (task 15): a one-time code by SMS to the number a user signs
// up with, and the check of the code they type. SMS only: the code is never
// read out on a voice call (safety.md). SMS reaches Indian mobiles over
// Twilio's international route with no DLT registration
// (https://www.twilio.com/en-us/guidelines/in/sms).
// Price: $0.05 per successful verification plus each SMS sent ($0.0083 to a
// US number); a failed or expired verification is not charged the $0.05
// (https://www.twilio.com/en-us/verify/pricing, read 30 Nov 2026).
// https://www.twilio.com/docs/verify/api/verification
// https://www.twilio.com/docs/verify/api/verification-check
import twilio from 'twilio';

export type SendResult = 'sent' | 'refused';

export interface VerifyService {
  send(phone: string): Promise<SendResult>;
  check(phone: string, code: string): Promise<boolean>;
}

export function twilioVerify(accountSid: string, authToken: string, serviceSid: string): VerifyService {
  const service = twilio(accountSid, authToken).verify.v2.services(serviceSid);
  return {
    send: async (phone) => {
      try {
        const verification = await service.verifications.create({ to: phone, channel: 'sms' });
        return verification.status === 'pending' ? 'sent' : 'refused';
      } catch {
        // Twilio refuses numbers it can't reach and too many sends to one number.
        return 'refused';
      }
    },
    check: async (phone, code) => {
      try {
        const result = await service.verificationChecks.create({ to: phone, code });
        return result.status === 'approved';
      } catch {
        // No pending verification for the number (expired, or too many tries).
        return false;
      }
    },
  };
}
