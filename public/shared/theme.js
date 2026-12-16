function themeToggle(){const dark=document.documentElement.dataset.theme!=='dark';document.documentElement.dataset.theme=dark?'dark':'light';localStorage.setItem('tf-theme',dark?'dark':'light')}
document.documentElement.dataset.theme=localStorage.getItem('tf-theme')||'light';
