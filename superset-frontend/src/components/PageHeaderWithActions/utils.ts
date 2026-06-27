import { t } from '@superset-ui/core';

// дефолтный текст, который будет отображаться если нет сохранненого другого текста
export const DEFAULT_HELP_TEMPLATE_TEXT = `# GGG ${t(
  'Help Center',
)}\n\nинформация еще не добавлена, можете ее добавить через состояние редактирования дашборда`;

// javascript: splitting strings
const splitProtocol = (need: boolean) => {
  let protocol = 'java';
  if (need) protocol += 'script:';
  return protocol;
};
export const PROTOCOL = splitProtocol(true);

// максимально допустимая длина текста для md формата help text
export const MAX_MARKDOWN_LENGTH = 2500;
