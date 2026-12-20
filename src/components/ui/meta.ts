export interface WhenNotToUse {
  when: string;
  why: string;
  instead: string;
}

export interface ComponentLimits {
  maxLabelChars?: number;
  maxPerView?: {
    prop?: string;
    value?: string;
    max: number;
  };
}

export interface ComponentMeta {
  component: string;
  whenNotToUse: WhenNotToUse[];
  limits?: ComponentLimits;
  aliases?: string[];
  replaces?: string[];
  allowedClasses?: string[];
  allowedStyles?: string[];
  example: string;
}
