// Backend language interface
export interface Language {
  code: string;
  name: string;
  native_name: string;
  image: string | null;
}

export type LanguageCode = string;
