import { useState, useEffect } from "react";
import { Card } from "react-bootstrap"
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";

import Icon from "@/components/Icon/Icon";
import OverlineTitle from "@/components/Text/Text";

import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import  "highlight.js/styles/a11y-light.css";
hljs.registerLanguage('javascript', javascript);

function CodePreview({...props}) {
    const [copyText] = useState(props.children);
    const { isCopied, copyToClipboard } = useCopyToClipboard();

    useEffect(() => {
        document.querySelectorAll("pre code:not(.hljs)").forEach((el) => {
            hljs.highlightElement(el);
        });
    }, [props.children]);

    return (
        <Card.Body className="pt-0">
            <div className="d-flex align-items-center code-toolbar py-2">
                <OverlineTitle>{props.title ? props.title : "Code Example"}</OverlineTitle>
                <div className="js-copy-wrap ms-auto">
                    <button type="button" onClick={() => copyToClipboard(copyText)} className="js-copy text-light">
                        <Icon name={`${isCopied ? 'copy-fill' : 'copy'}`}></Icon>
                        <span className="js-copy-tooltip">
                            {isCopied ? "Copied" : "Copy"}
                        </span>
                    </button>
                </div>
            </div>
            <pre>
                <code className="code-preview bg-lighter language-javascript">{props.children}</code>
            </pre>
        </Card.Body>
    )
}

export default CodePreview