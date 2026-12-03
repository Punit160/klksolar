import { Card } from 'react-bootstrap';

import Layout from '../../layout/default';
import Block from '../../components/Block/Block';
import Kanban from '../../components/Kanban/Kanban';

function KanbanBasicPage() {

  // kanban data
  const kanbanBasicData = [
    {
      id: "col1",
      label: "in Process",
      items: [
          {
            id: "1", 
            content: "Plan marketing campaign"
          },
          {
            id: "2", 
            content: "Collect design assets"
          },
      ],
    },
    {
      id: "col2",
      label: "Working",
      items: [
          {
            id: "3", 
            content: "Do Something!"
          }, 
          {
            id: "4", 
            content: "Run?"
          }, 
      ],
    },
    {
      id: "col3", 
      label: "Done",
      items: [
          {
            id: "5", 
            content: "All right"
          }, 
          {
            id: "6", 
            content: "Ok!"
          }, 
      ],
    }, 
  ];

  // kanban colored data
  const kanbanBasicColoredData = [
    {
      id: "item-1",
      label: "in Process",
      theme: "kanban-primary",
      items: [
          {
            id: "content-1",
            content: "Plan marketing campaign"
          },
          {
            id: "content-2",
            content: "Collect design assets"
          },
      ],
    },
    {
      id: "item-2",
      label: "Working",
      theme: "kanban-warning",
      items: [
          {
            id: "content-3",
            content: "Do Something!"
          }, 
          {
            id: "content-4",
            content: "Run?"
          }, 
      ],
    },
    {
      id: "item-3", 
      label: "Done",
      theme: "kanban-success",
      items: [
          {
            id: "content-5",
            content: "All right"
          }, 
          {
            id: "content-6",
            content: "Ok!"
          }, 
      ],
    }, 
  ];

  return (
    <Layout title="Kanban Basic" content="container">
        <Block.Head page>
        <Block.HeadContent>
            <Block.Title>Kanban Board</Block.Title>
            <Block.Text className="lead">Kanban board using <a href="https://dndkit.com/" target="_blank" rel="noreferrer">dndkit</a> plugin.</Block.Text>
        </Block.HeadContent>
      </Block.Head>

      <Block>
        <Block.Head className="wide-md">
          <Block.HeadContent>
            <Block.Title tag="h3">Basic Example</Block.Title>
          </Block.HeadContent>
        </Block.Head>
        <Card>
          <Card.Body>
            <Kanban data={kanbanBasicData}/>
          </Card.Body>
        </Card>
      </Block>

      <Block>
        <Block.Head className="wide-md">
          <Block.HeadContent>
            <Block.Title tag="h3">Colored Example</Block.Title>
          </Block.HeadContent>
        </Block.Head>
        <Card>
          <Card.Body>
            <Kanban containerClass="kanban-colored" data={kanbanBasicColoredData}/>
          </Card.Body>
        </Card>
      </Block>

    </Layout>
  )
}

export default KanbanBasicPage;