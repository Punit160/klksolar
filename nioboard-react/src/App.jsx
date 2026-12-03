import isPropValid from '@emotion/is-prop-valid';
import { StyleSheetManager } from 'styled-components';
import Router from "./router";

const App = () => {
  return (
    <StyleSheetManager shouldForwardProp={isPropValid}>
      <Router />
    </StyleSheetManager>
  );
};
export default App;
