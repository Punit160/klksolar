import React, { useEffect, useState, createContext, useContext } from 'react';

const layoutConfig = {
  sidebarCompact:false,
  sidebarActive:false,
  sidebarVariant:'theme',
  sidebarCollapse:'lg',
  headerActive:false,
  headerTransition:false,
  headerVariant:'white',
  headerCollapse:'lg',
  breaks:{
    mb: 420, sm: 576, md: 768, lg: 992, xl: 1200, xxl: 1540, any: Infinity
  }
}


function readCompact() {
  try {
    return localStorage.getItem("klk-sidebar") === "compact";
  } catch {
    return false;
  }
}

const LayoutContext = createContext();
const LayoutUpdateContext = createContext();


export function useLayout(){
  return useContext(LayoutContext);
}

export function useLayoutUpdate(){
  return useContext(LayoutUpdateContext);
}

function LayoutProvider( {children}) {

  const [layout, setLayout] = useState(() => ({ ...layoutConfig, sidebarCompact: readCompact() }));

  const updateLayout = {
    sidebarCompact: function(){
      const sidebarCompact = !layout.sidebarCompact;
      try { localStorage.setItem("klk-sidebar", sidebarCompact ? "compact" : "open"); } catch { /* keep the choice for this visit */ }
      setLayout({ ...layout, sidebarCompact });
    },
    sidebarMobile: function() {
      const newLayout = {...layout, sidebarActive: !layout.sidebarActive}
      setLayout(newLayout);
    },
    headerMobile: function() {
      const newLayout = {
        ...layout, 
        headerActive: !layout.headerActive
      }
      setLayout(newLayout);
    }
  }

  useEffect(() => {
    const body = document.body;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0].contentRect.width;
      setLayout((current) => {
        const headerBreak = current.breaks[current.headerCollapse];
        const sidebarBreak = current.breaks[current.sidebarCollapse];
        let next = current;
        if (width > headerBreak && (current.headerActive || current.headerTransition)) {
          next = { ...next, headerTransition: false, headerActive: false };
        }
        if (width > sidebarBreak && current.sidebarActive) {
          next = { ...next, sidebarActive: false };
        }
        return next === current ? current : next;
      });
    });
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  return (
    <LayoutContext.Provider value={layout}>
      <LayoutUpdateContext.Provider value={updateLayout}>
          {children}
      </LayoutUpdateContext.Provider>
    </LayoutContext.Provider>
  )
}

export default LayoutProvider