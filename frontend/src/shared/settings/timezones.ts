/** IANA zones for the timezone select: UTC and Ho Chi Minh first-class, the current value always present, the rest sorted. */
export const timezoneOptions = (current: string): string[] => [...new Set(['UTC', 'Asia/Ho_Chi_Minh', current, ...Intl.supportedValuesOf('timeZone')])].sort();
