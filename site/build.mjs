// Build an isolated Pages tree from committed files. This never changes the
// working tree, Git index or branches. Usage: node site/build.mjs
import { execFileSync } from 'node:child_process';
const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trimEnd();
const entries = git('ls-tree','HEAD:site').split('\n')
    .filter(line=>!line.endsWith('\tbuild.mjs'));
const font = git('rev-parse','HEAD:pointercrate-core-pages/static/fonts/norwester.otf');
const flags = git('rev-parse','HEAD:pointercrate-demonlist-pages/static/images/flags');
const license = git('rev-parse','HEAD:LICENSE');
entries.push('100644 blob '+font+'\tnorwester.otf','040000 tree '+flags+'\tflags','100644 blob '+license+'\tLICENSE');
process.stdout.write(execFileSync('git',['mktree'],{input:entries.join('\n')+'\n'}));
