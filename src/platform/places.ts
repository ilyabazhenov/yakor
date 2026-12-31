import { homedir } from 'node:os';
import { join } from 'node:path';

/** Все места, куда Yakor смотрит и пишет. В тестах они ведут во временную папку. */
export interface Places {
  home: string;
  /** Файлы, на которые указывают переменные. */
  yakor: string;
  brew: string[];
  javaSystem: string;
  apps: string;
  pythonSystem: string;
}
export const places = (home = homedir()): Places => ({
  home,
  yakor: join(home, '.yakor'),
  brew: ['/opt/homebrew', '/usr/local'],
  javaSystem: '/Library/Java/JavaVirtualMachines',
  apps: '/Applications',
  pythonSystem: '/Library/Frameworks/Python.framework/Versions',
});
