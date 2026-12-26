// Build from the fork's UI sources. Only static output goes on gh-pages.
import {mkdirSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const out=resolve(process.argv[2] || 'site/dist');
const root='/pointercrate';
const read=p=>readFileSync(p,'utf8');
function put(p,content) {
    const dest=resolve(out,p);
    mkdirSync(dirname(dest),{recursive:true});
    writeFileSync(dest,content);
}
function copy(path,dest) {
    cpSync(path,resolve(out,dest),{recursive:true});
}
function rewrite(path,fn) {
    put(path,fn(read(resolve(out,path))));
}
function replace(text,from,to) {
    if (!text.includes(from)) throw Error('Upstream template changed at '+from);
    return text.replace(from,to);
}
put('.nojekyll','');
import {backup} from './backup.mjs';
backup(put);
copy('LICENSE','LICENSE');
copy('pointercrate-core-pages/static','static/core');
copy('pointercrate-demonlist-pages/static','static/demonlist');
copy('pointercrate-user-pages/static/css/account.css','static/user/css/account.css');
for (const name of ['app.js','mirror.mjs','leaderboard.mjs','api.js','account.js','style.css','facts.json']) copy('site/'+name,name);

// Prefix the site's absolute imports without changing the Rust server's files.
const scripts=['core/js/modules/form','core/js/modules/localization','core/js/modules/theme',
    'demonlist/js/modules/statsviewer','demonlist/js/modules/demonlist',
    'demonlist/js/statsviewer/individual','demonlist/js/statsviewer/nation','demonlist/js/demonlist'];
for(const name of scripts) rewrite('static/'+name+'.js',s=>s.replaceAll('/static',root+'/static'));

rewrite('static/core/js/modules/form.js',s=>replace(s,
    'return mkReq("GET", endpoint, headers);','return window.readPublicAPI(endpoint);'));
rewrite('static/core/js/modules/localization.js',s=>replace(s,
    'window.location.reload();','window.location.replace(window.localeURL(code));'));
rewrite('static/core/js/modules/theme.js',s=>s.replace('path=/;', 'path='+root+'/;'));
rewrite('static/demonlist/js/modules/statsviewer.js',s=>replace(replace(s,
    '`/${document.documentElement.dataset.list}/statsviewer/heatmap.css`',
    '`https://pointercrate.com/${window.active_list}/statsviewer/heatmap.css`'),
    '`/${window.active_list}/permalink/` + demon.id + "/"','window.listURL + "?level=" + demon.id'));
rewrite('static/demonlist/images/world.svg',s=>s.replace(/<link[^>]+heatmap\.css[^>]+>/,''));
rewrite('static/demonlist/js/demonlist.js',s=>{
    // Keep the original position history table. Writes and the time machine
    // use the upstream service, so those forms are not mounted on Pages.
    return s.slice(0,s.indexOf('$(window)')) +
        'export '+s.slice(s.indexOf('function initializeHistoryTable()'),s.indexOf('function initializePositionChart()'))
            .replace('  get("/api/', '  return get("/api/');
});
const tpl=(name,lang)=>read('site/templates/'+name+'-'+lang+'.html');
for(const lang of ['en','ru']) {
    const locale=lang==='ru'?'ru-RU':'en-US';
    const base=root+(lang==='ru'?'/ru':'');
    for(const list of ['demonlist','ratedplus']) {
        const views=[['overview',''],['stats','statsviewer/'],['nl','statsviewer/nations/']];
        if(list==='demonlist') views.push(['account','account/']);
        for(const [view,suffix] of views) {
            const account=view==='account';
            const stats=view==='stats'||view==='nl';
            const page=account?base+'/account/':base+'/'+list+'/'+suffix;
            const content=tpl(view,lang).replaceAll('/demonlist/', '/'+list+'/')
                .replaceAll('/static/'+list+'/', '/static/demonlist/');
            const styles=['core/css/icon','core/css/nav','core/css/main','core/css/ui','core/css/core','core/css/fa.all.min',
                account?'user/css/account':'demonlist/css/'+(stats?'statsviewer':'demonlist'),'core/css/sidebar'];
            const modules=['core/js/modules/localization','core/js/modules/theme'];
            if(stats) modules.push('demonlist/js/statsviewer/'+(view==='nl'?'nation':'individual'));
            const portal='https://ultrausa-demonlist-accounts.mostfamousorauser.chatgpt.site/?'+(lang==='ru'?'lang=ru&amp;':'')+'submit='+list;
            const recordLink=lang==='ru'?'Отправка рекордов':'Record Submitter';
            const navigation=(tpl('header',lang)+(view==='stats'?content.replace('<span id="rank"></span>','<span id="rank"></span><a class="link" id="show-placement" hidden>'+(lang==='ru'?'Показать в рейтинге':'Show on leaderboard')+'</a>').replace('</nav>','<a class="button white hover no-shadow" href="'+base+'/'+list+'/statsviewer/?player=-1754202538"><b>UltraUSA</b></a></nav>'):content))
              .replace(/<section [^>]*id="submit"[^>]*>[\s\S]*?<\/section>/,
                '<section class="panel fade" id="submit"><div class="underlined"><h2>'+recordLink+'</h2></div><p>'+
                (lang==='ru'?'Рекорды, соответствующие требованиям, публикуются автоматически в списке Ultrausa.':'Qualifying records appear automatically on the Ultrausa mirror.')+
                '</p><a class="blue hover button" href="'+portal+'">'+(lang==='ru'?'Отправить рекорд':'Submit a record!')+'</a></section>')
              .replace(/href="https:\/\/pointercrate.com\/(?:demonlist|ratedplus)\/\?submitter=true">[^<]+/g,'href="'+portal+'">'+recordLink);
            const html=`<!doctype html>
<html lang="${locale}" data-theme="light" data-list="${list}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${account?(lang==='ru'?'Личный кабинет':'User Area'):stats?'Stats Viewer':list==='ratedplus'?'Rated+ List':'Geometry Dash Demonlist'} · Pointercrate Mirror</title>
<script src="${root}/api.js?v=9"></script>
<script src="https://ajax.googleapis.com/ajax/libs/jquery/3.1.1/jquery.min.js"></script>
<script src="https://ajax.googleapis.com/ajax/libs/jqueryui/1.12.1/jquery-ui.min.js"></script>
${['ui','nav','misc'].map(n=>'<script src="'+root+'/static/core/js/'+n+'.js"></script>').join('\n')}
${styles.map(n=>'<link rel="stylesheet" href="'+root+'/static/'+n+'.css">').join('\n')}
<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Montserrat|Montserrat:light,bold">
<link rel="stylesheet" href="${root}/style.css?v=5">
${modules.map(n=>'<script type="module" src="'+root+'/static/'+n+'.js"></script>').join('\n')}
${stats?'':'<script type="module" src="'+root+(account?'/account.js':'/app.js?v=8')+'"></script>'}
</head>
<body>
<div class="content">
${navigation.replaceAll('/static/',root+'/static/').replace(/href="\/(account|demonlist|ratedplus)\//g,'href="'+base+'/$1/')}
<div id="bg"></div></div>
${view==='overview'?'<template id="history">'+tpl('history',lang)+'</template>':''}
<footer class="center"><span class="overline pad">Independent Pointercrate mirror by Ultrausa</span>
<div><a class="link" href="https://pointercrate.com/">Pointercrate</a> · <a class="link" href="https://github.com/Ultrausa/pointercrate">Source code</a> · <a class="link" href="#top">Back to top</a></div>
<div id="sync" role="status"></div></footer>
</body></html>`;
            put(page.slice(root.length+1)+'index.html',html);
            if(list==='demonlist' && !suffix && lang==='en') put('index.html',html);
        }
    }
}
