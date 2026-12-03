import isPropValid from '@emotion/is-prop-valid';
import { StyleSheetManager } from 'styled-components';
import Router from "./router";
import { AuthProvider } from "./data/AuthContext";
import { RmsProvider } from "./data/RmsContext";

const App = () => {
  return (
    <StyleSheetManager shouldForwardProp={isPropValid}>
      <AuthProvider>
        <RmsProvider>
          <Router />
        </RmsProvider>
      </AuthProvider>
    </StyleSheetManager>
  );
};
export default App;
