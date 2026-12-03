import {useLayoutEffect, useRef} from 'react'
import { Form } from 'react-bootstrap';
import Choices from 'choices.js';

function Tags({defaultValue, disabled, className, placeholder, removeItemButton, ...props}) {

  const tagsInput = useRef(null);

  useLayoutEffect( ()=> {
    let plainText = tagsInput.current.classList.contains('form-control-plaintext');
    let containerInner = `${plainText ? 'choices__inner-plaintext' : ''}`;

    new Choices(tagsInput.current, {
      silent: true,
      allowHTML: false,
      placeholder: true,
      placeholderValue: placeholder,
      removeItemButton: false || removeItemButton,
      classNames: {
        containerInner: ['choices__inner', ...containerInner ],
      }
    });

  })

  return (
    <>
      <Form.Control className={className} ref={tagsInput} defaultValue={defaultValue} disabled={disabled}></Form.Control>
    </>
  )
}

export default Tags