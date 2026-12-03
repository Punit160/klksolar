import { Card} from 'react-bootstrap';

import Layout from '../../layout/default';
import Block from '../../components/Block/Block';
import CodePreview from '../../components/CodePreview/CodePreview';

function SizingPage() {
  return (
    <Layout title="Sizing" content="container">
      <Block.Head page className="wide-md">
        <Block.HeadContent>
            <Block.Title>Sizing</Block.Title>
            <Block.Text>Easily make an element as wide or as tall with our width and height utilities.</Block.Text>
        </Block.HeadContent>
      </Block.Head>

      <Block>
        <Block.Head className="wide-md">
          <Block.HeadContent>
            <Block.Title tag="h3">Width</Block.Title>
            <Block.Text>Includes support for <code>25%, 50%, 75%, 100%</code> and auto by default. Modify those values as you need to generate different utilities here.</Block.Text>
          </Block.HeadContent>
        </Block.Head>
        <Card>
          <Card.Body>
            <div className="w-25 p-3 bg-lighter">25%</div>
            <div className="w-50 p-3 bg-lighter">50%</div>
            <div className="w-75 p-3 bg-lighter">75%</div>
            <div className="w-100 p-3 bg-lighter">100%</div>
            <div className="w-auto p-3 bg-lighter">auto</div>
          </Card.Body>
          <CodePreview>
          {`<div className="w-25 p-3 bg-lighter">25%</div>
<div className="w-50 p-3 bg-lighter">50%</div>
<div className="w-75 p-3 bg-lighter">75%</div>
<div className="w-100 p-3 bg-lighter">100%</div>
<div className="w-auto p-3 bg-lighter">auto</div>
`}
          </CodePreview>
        </Card>
      </Block>

      <Block>
        <Block.Head className="wide-md">
          <Block.HeadContent>
            <Block.Title tag="h3">Height</Block.Title>
            <Block.Text>Includes support for <code>25%, 50%, 75%, 100%</code>, and auto by default. Modify those values as you need to generate different utilities here.</Block.Text>
          </Block.HeadContent>
        </Block.Head>
        <Card>
          <Card.Body>
            <div style={{height: "200px"}} className="bg-lighter small d-flex">
                <div className="h-25 d-inline-block p-1 p-md-2 bg-light me-2">25%</div>
                <div className="h-50 d-inline-block p-1 p-md-2 bg-light me-2">50%</div>
                <div className="h-75 d-inline-block p-1 p-md-2 bg-light me-2">75%</div>
                <div className="h-100 d-inline-block p-1 p-md-2 bg-light me-2">100%</div>
                <div className="h-auto d-inline-block p-1 p-md-2 bg-light me-2">auto</div>
            </div>
          </Card.Body>
          <CodePreview>
          {`<div className="h-25 d-inline-block p-1 p-md-2 bg-light me-2">25%</div>
<div className="h-50 d-inline-block p-1 p-md-2 bg-light me-2">50%</div>
<div className="h-75 d-inline-block p-1 p-md-2 bg-light me-2">75%</div>
<div className="h-100 d-inline-block p-1 p-md-2 bg-light me-2">100%</div>
<div className="h-auto d-inline-block p-1 p-md-2 bg-light me-2">auto</div>
`}
          </CodePreview>
        </Card>
      </Block>
    </Layout>
  )
}

export default SizingPage