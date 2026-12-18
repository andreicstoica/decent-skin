export function stripCssComments(source: string): string;
export function stripJsComments(source: string): string;
export function checkCssSource(source: string, relPath: string): string[];
export function checkTsSource(source: string, relPath: string): string[];
export function checkDesignRepo(rootDir: string): string[];
