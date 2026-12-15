import React, {useEffect} from 'react'
import classNames from 'classnames'

import slideUp from '@/utilities/slideUp';
import slideDown from '@/utilities/slideDown';
import getParents from '@/utilities/getParents';

import { NavLink, Link } from "react-router-dom";
import { useAuth } from '@/data/AuthContext';

function MenuHeading({className, text, ...props }) {
const compClass = classNames({
    'nk-menu-heading': true,
    [className]: className
});
    return (
        <li className={compClass}>
            <h6 className="overline-title">{text || props.children}</h6>
        </li>
    )
}

function MenuItemTemplate({ text,icon }) {
    return (
        <>
            {icon && <span className="nk-menu-icon"><em className={`icon ni ni-${icon}`}></em></span>}
            {text && <span className="nk-menu-text">{text}</span>}
        </>
    )
}

function MenuItemLink({ text,icon,sub,to,blank,onClick }) {
    return (
        <>
            {(!blank && !sub) && <NavLink className="nk-menu-link" to={to}><MenuItemTemplate icon={icon} text={text} /></NavLink>}
            {blank && <Link className="nk-menu-link" to={to} target="_blank"><MenuItemTemplate icon={icon} text={text} /></Link>}
            {sub && <a className="nk-menu-link nk-menu-toggle" onClick={onClick} href="#expand"><MenuItemTemplate icon={icon} text={text} /></a>}
        </>
    )
}

function MenuItem({ sub, className, ...props }) {
    const compClass = classNames({
        'nk-menu-item': true,
        'has-sub': sub,
        [className]: className
    });
    return (
        <li className={compClass}>
            {props.children}
        </li>
    )
}

function MenuSub({mega, className, ...props }) {
    const compClass = classNames({
        'nk-menu-sub': true,
        [className]: className
    });
    return (
        <ul className={compClass}>
            {props.children}
        </ul>
    )
}

function MenuList({className, ...props }) {
    const compClass = classNames({
        'nk-menu': true,
        [className]: className
    });
    return (
        <ul className={compClass}>
            {props.children}
        </ul>
    )
}

function Menu() {
    const { can } = useAuth();

    // variables for Sidebar
    let menu = {
        classes: {
            main: 'nk-menu',
            item:'nk-menu-item',
            link:'nk-menu-link',
            toggle: 'nk-menu-toggle',
            sub: 'nk-menu-sub',
            subparent: 'has-sub',
            active: 'active',
            current: 'current-page'
        },
    };

    let currentLink = function(selector){
        let elm = document.querySelectorAll(selector);
        elm.forEach(function(item){
            var activeRouterLink = item.classList.contains('active');
            if (activeRouterLink) {
                let parents = getParents(item,`.${menu.classes.main}`, menu.classes.item);
                parents.forEach(parentElemets =>{
                    parentElemets.classList.add(menu.classes.active, menu.classes.current);
                    let subItem = parentElemets.querySelector(`.${menu.classes.sub}`);
                    subItem !== null && (subItem.style.display = "block")
                })
                
            } else {
                item.parentElement.classList.remove(menu.classes.active, menu.classes.current);
            }
        })
    } 


    // dropdown toggle
    let dropdownToggle = function(elm){
        let parent = elm.parentElement;
        let nextelm = elm.nextElementSibling;
        let speed = nextelm.children.length > 5 ? 400 + nextelm.children.length * 10 : 400;
        if(!parent.classList.contains(menu.classes.active)){
            parent.classList.add(menu.classes.active);
            slideDown(nextelm,speed);
        }else{
            parent.classList.remove(menu.classes.active);
            slideUp(nextelm,speed);
        }
    }

    // dropdown close siblings
    let closeSiblings = function(elm){
        let parent = elm.parentElement;
        let siblings = parent.parentElement.children;
        Array.from(siblings).forEach(item => {
        if(item !== parent){
            item.classList.remove(menu.classes.active);
            if(item.classList.contains(menu.classes.subparent)){
            let subitem = item.querySelectorAll(`.${menu.classes.sub}`);
            subitem.forEach(child => {
                child.parentElement.classList.remove(menu.classes.active);
                slideUp(child,400);
            })
            }
        }
        });
    }

    let menuToggle = function(e){
        e.preventDefault();
        let item = e.target.closest(`.${menu.classes.toggle}`)
        dropdownToggle(item);
        closeSiblings(item);
    }
    
    useEffect(() =>{
        currentLink(`.${menu.classes.link}`);
        // eslint-disable-next-line
    },[null])

  return (
    <MenuList>
        <MenuItem>
            <MenuItemLink icon="dashboard" text="Dashboard" to="/"/>
        </MenuItem>
        <MenuHeading text="Plants" />
        <MenuItem>
            <MenuItemLink icon="users" text="Consumers" to="/consumers"/>
        </MenuItem>
        <MenuItem>
            <MenuItemLink icon="building" text="Plants" to="/plants"/>
        </MenuItem>
        <MenuItem>
            <MenuItemLink icon="map" text="Site map" to="/plants/map"/>
        </MenuItem>
        <MenuItem>
            <MenuItemLink icon="setting" text="Equipment" to="/equipment"/>
        </MenuItem>
        {can("plants.write") && (
            <MenuItem>
                <MenuItemLink icon="plus" text="Register plant" to="/plants/register"/>
            </MenuItem>
        )}
        {can("import") && (
            <MenuItem>
                <MenuItemLink icon="upload" text="Import plants" to="/plants/import"/>
            </MenuItem>
        )}
        <MenuHeading text="Monitoring" />
        <MenuItem>
            <MenuItemLink icon="activity" text="Live monitoring" to="/monitoring"/>
        </MenuItem>
        <MenuItem>
            <MenuItemLink icon="sun" text="Generation reports" to="/reports"/>
        </MenuItem>
        <MenuItem>
            <MenuItemLink icon="signal" text="Working status" to="/reports/working"/>
        </MenuItem>
        <MenuHeading text="S-Miles" />
        <MenuItem>
            <MenuItemLink icon="reload" text="Data sync" to="/sync"/>
        </MenuItem>
        <MenuItem>
            <MenuItemLink icon="file-docs" text="Plant logs" to="/logs"/>
        </MenuItem>
        {can("users") && (
            <>
                <MenuHeading text="Access" />
                <MenuItem>
                    <MenuItemLink icon="users" text="Users" to="/users"/>
                </MenuItem>
                <MenuItem>
                    <MenuItemLink icon="file-docs" text="Entered generation" to="/generation/entry"/>
                </MenuItem>
                <MenuItem>
                    <MenuItemLink icon="link" text="Plant link" to="/integration"/>
                </MenuItem>
                <MenuItem>
                    <MenuItemLink icon="upload" text="NBPDCL" to="/nbpdcl"/>
                </MenuItem>
            </>
        )}
    </MenuList>
  )
}

export default Menu