import { describe, expect, it } from 'vitest';
import { pickDescription } from './description';

const both = { description: 'English text', descriptionVi: 'Văn bản tiếng Việt' };
const englishOnly = { description: 'English text', descriptionVi: null };

describe('pickDescription', () => {
  it('Vietnamese UI uses the Vietnamese text when it exists', () => {
    expect(pickDescription(both, 'vi')).toEqual({ text: 'Văn bản tiếng Việt', original: false });
  });
  it('Vietnamese UI falls back to the English text and flags it as the original', () => {
    expect(pickDescription(englishOnly, 'vi')).toEqual({ text: 'English text', original: true });
    expect(pickDescription({ description: 'English text', descriptionVi: '' }, 'vi')).toEqual({ text: 'English text', original: true });
  });
  it('English UI always uses the English text, never flagged', () => {
    expect(pickDescription(both, 'en')).toEqual({ text: 'English text', original: false });
    expect(pickDescription(englishOnly, 'en')).toEqual({ text: 'English text', original: false });
  });
  it('nothing when there is no text, or only a Vietnamese one in an English UI', () => {
    expect(pickDescription(undefined, 'vi')).toBeNull();
    expect(pickDescription({ description: null, descriptionVi: null }, 'vi')).toBeNull();
    expect(pickDescription({ description: null, descriptionVi: 'Chỉ tiếng Việt' }, 'en')).toBeNull();
    expect(pickDescription({ description: null, descriptionVi: 'Chỉ tiếng Việt' }, 'vi')).toEqual({ text: 'Chỉ tiếng Việt', original: false });
  });
});
