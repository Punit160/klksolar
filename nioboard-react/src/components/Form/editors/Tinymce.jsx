import { useRef } from 'react';
import { Editor } from '@tinymce/tinymce-react';
// TinyMCE so the global var exists
import 'tinymce/tinymce';
// DOM model
import 'tinymce/models/dom/model'
// Theme
import 'tinymce/themes/silver';
// Plugins
import 'tinymce/plugins/wordcount';
// Toolbar icons
import 'tinymce/icons/default';
import '../../../assets/scss/libs/editors/tinymce.scss';

function Tinymce({height, toolbar, menubar, inline, initialValue, ...props}) {
    const editorRef = useRef(null);
    return (
        <Editor
            licenseKey='gpl'
            onInit={(evt, editor) => editorRef.current = editor}
            initialValue={initialValue}
            init={{
                plugins: ['wordcount'],
                height: height || 300,
                skin: false,
                branding: false,
                promotion: false,
                toolbar: toolbar,
                menubar: menubar,
                inline: inline
            }}
        />
    )
}

export default Tinymce;
