import type { ComponentMeta } from "./meta";

export const backButtonMeta = {
  component: "BackButton",
  whenNotToUse: [
    {
      when: "Closing a modal dialog",
      why: "Dialogs dismiss with a close button or Cancel, not a back chevron.",
      instead: ".modal__close or .btn.btn--quiet",
    },
    {
      when: "Primary or destructive actions",
      why: "BackButton is always a quiet navigation return control.",
      instead: ".btn or .btn.btn--danger",
    },
  ],
  limits: {
    maxLabelChars: 24,
  },
  allowedClasses: ["detail__back"],
  allowedStyles: [],
  aliases: ["back link", "return button"],
  example: '<BackButton className="detail__back" onClick={onBack}>All Shots</BackButton>',
} satisfies ComponentMeta;
