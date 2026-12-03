/** AI answers are plain text by contract: `<` and `>` never reach the database, so nothing can ever look like a tag. */
export const stripAngleBrackets = (text: string): string => text.replace(/[<>]/g, '').trim();
