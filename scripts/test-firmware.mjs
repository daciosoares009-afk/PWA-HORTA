import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const nativeCompiler =
  process.env.AGROSENSE_CXX ||
  (process.platform === 'win32'
    ? path.join(
        process.env.USERPROFILE,
        '.platformio',
        'packages',
        'toolchain-gccmingw32',
        'bin',
        'g++.exe',
      )
    : 'g++');
if (process.platform === 'win32' && !existsSync(nativeCompiler))
  throw new Error(
    'Instale platformio/toolchain-gccmingw32 ou defina AGROSENSE_CXX com um compilador C++ compatível.',
  );
mkdirSync('.local', { recursive: true });
const output = path.resolve(
  '.local',
  process.platform === 'win32' ? 'firmware-tests.exe' : 'firmware-tests',
);
const childEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path'),
);
childEnvironment[process.platform === 'win32' ? 'Path' : 'PATH'] =
  `${path.isAbsolute(nativeCompiler) ? path.dirname(nativeCompiler) + path.delimiter : ''}${process.env.Path ?? process.env.PATH ?? ''}`;
const build = spawnSync(
  nativeCompiler,
  [
    '-std=c++11',
    '-Wall',
    '-Wextra',
    '-Werror',
    '-static',
    '-Ifirmware/lib/AgroControl',
    'firmware/test/native/main.cpp',
    '-o',
    output,
  ],
  { stdio: 'inherit', env: childEnvironment },
);
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);
const run = spawnSync(output, [], { stdio: 'inherit' });
if (run.error) throw run.error;
process.exit(run.status ?? 1);
