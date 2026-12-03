export function initTheme() {
    const themeToggles = document.querySelectorAll('.btn-theme-toggle');
    
    
    const savedTheme = localStorage.getItem('theme');
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    if (savedTheme === 'dark' || (!savedTheme && systemPrefersDark)) {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    }
  
    
    themeToggles.forEach(btn => {
      btn.addEventListener('click', () => {
        const isDark = document.documentElement.classList.toggle('dark');
        document.documentElement.classList.toggle('light', !isDark);
        
        localStorage.setItem('theme', isDark ? 'dark' : 'light');
        
        updateIcons();
      });
    });
  
    updateIcons();
  }
  
  function updateIcons() {
    const isDark = document.documentElement.classList.contains('dark');
    const icons = document.querySelectorAll('.icon-theme');
    
    icons.forEach(icon => {
      if (isDark) {
        icon.setAttribute('icon', 'lucide:sun');
      } else {
        icon.setAttribute('icon', 'lucide:moon');
      }
    });
  }
  
  document.addEventListener('DOMContentLoaded', initTheme);