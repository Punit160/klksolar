import React from 'react'
import classNames from 'classnames'

import SimpleBar from 'simplebar-react'
import { Logo } from '@/components'
import { formatDate } from '@/data/rmsData'
import { useRms } from '@/data/RmsContext'
import Menu from './Menu'
import ToggleCompact from '../Toggle/Compact'
import ToggleSidebar from '../Toggle/Sidebar'

import { useLayout, useLayoutUpdate } from './../LayoutProvider'; 

function Sidebar() {
  const layout = useLayout();
  const { live, reportDate } = useRms();
  const layoutUpdate = useLayoutUpdate();

  const compClass= classNames({
    'nk-sidebar nk-sidebar-fixed':true,
    'is-compact': layout.sidebarCompact,
    'sidebar-active': layout.sidebarActive,
    [`is-${layout.sidebarVariant}`]: layout.sidebarVariant,
  });

  return (
    <>
      {layout.sidebarActive && <div className="sidebar-overlay" onClick={layoutUpdate.sidebarMobile}></div>}
      <div className={compClass}>
          <div className="nk-sidebar-element nk-sidebar-head">
              <div className="nk-sidebar-brand">
                  <div className="rms-brand">
                      <Logo />
                      <span className="rms-brand-meta">Enterprise fleet</span>
                  </div>
                  <ToggleCompact />
                  <ToggleSidebar />
              </div>
          </div>
          <div className="nk-sidebar-element nk-sidebar-body">
              <div className="nk-sidebar-content">
                <SimpleBar className="nk-sidebar-menu">
                  <Menu/>
                </SimpleBar>
                <div className="rms-sidebar-foot">
                  <span>{live ? "Live plants" : "Last reading"}</span>
                  <strong>{formatDate(reportDate)}</strong>
                </div>
              </div>
          </div>
      </div>
    </>
  )
}

export default Sidebar