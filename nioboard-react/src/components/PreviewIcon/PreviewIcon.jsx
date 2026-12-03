import { useState } from "react";
import { Card } from "react-bootstrap";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";

import Icon from "@/components/Icon/Icon";

function PreviewIconList({...props}) {
  return (
    <ul className="preview-icon-list">
        {props.children}
    </ul>
  )
}

function PreviewIcon({title, icon, ...props}) {
  const [copyText] = useState(`<Icon name="${icon}"></Icon>`);
  const { isCopied, copyToClipboard } = useCopyToClipboard();

  return (
    <li className="preview-icon-item">
        <Card className="h-100 preview-icon-box">
            <button type="button" onClick={() => copyToClipboard(copyText)} className="btn btn-icon btn-clipboard js-copy text-light">
                <Icon name={`${isCopied ? 'copy-fill' : 'copy'}`}></Icon>
                <span className="js-copy-tooltip">
                  {isCopied ? "Copied" : "Copy"}
                </span>
            </button>
            <div className="preview-icon-wrap">
                <Icon name={icon}></Icon>
            </div>
            <span className="preview-icon-name">{title}</span>
        </Card>
    </li>
  )
}

PreviewIcon.List = PreviewIconList;

export default PreviewIcon;