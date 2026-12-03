import Layout from '../../layout/default';
import Block from '../../components/Block/Block';
import Kanban from '../../components/Kanban/Kanban';

function KanbanCustomPage() {

  // kanban data
  const kanbanCustomData = [
    {
      id: "col1",
      label: "Open",
      theme: "kanban-light",
      items: [
        {
            id: "1",
            title: "NioBoard Design Kit Update",
            content: "Update the new UI design for nioboard template with based on feedback"
        },
        {
            id: "2",
            title: "Implement Design into Template",
            content: "Start implementing new design in Coding nioboard."
        },
        {
            id: "3",
            title: "NioBoard React Version",
            content: "Implement new UI design in react version nioboard template as soon as possible."
        }
      ]
    },
    {
      id: "col2",
      label: "In Progress",
      theme: "kanban-primary",
      items: [
        {
            id: "4",
            title: "Techyspec Keyword Research",
            content: "Keyword recarch for techyspec business profile and there other websites, to improve ranking."
        }, 
        {
            id: "5",
            title: "Fitness Next Website Design",
            content: "Design a awesome website for fitness_next new product launch."
        }, 
        {
            id: "6",
            title: "Runnergy Website Redesign",
            content: "Redesign there old/backdated website new modern and clean look keeping minilisim in mind."
        }, 
        {
            id: "7",
            title: "Wordlab Android App",
            content: "Wordlab Android App with with react native."
        }
      ]
    },
    {
      id: "col3", 
      label: "In Review",
      theme: "kanban-warning",
      items: [
        {
            id: "8",
            title: "Oberlo Development",
            content: "Complete website development for Oberlo limited."
        }, 
        {
            id: "9",
            title: "IOS app for Getsocio",
            content: "Design and develop app for Getsocio IOS."
        },
        {
            id: "10",
            title: "Android app for Softnio",
            content: "Design and develop app for Softnio."
        }
      ]
    }, 
    {
      id: "col4", 
      label: "Issues",
      theme: "kanban-danger",
      items: [
        {
            id: "11",
            title: "Qualitative research planning",
            content: "Complete website development for Oberlo limited."
        },
        {
            id: "12",
            title: "Qualitative research planning",
            content: "Complete website development for Oberlo limited."
        },
      ]
    }, 
    {
      id: "col5", 
      label: "Completed",
      theme: "kanban-success",
      items: [
        {
            id: "13",
            title: "Nioboard project done",
            content: "Complete website development for Oberlo limited."
        }
      ]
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
        <Kanban containerClass="kanban-custom-board" data={kanbanCustomData}/>
      </Block>

    </Layout>
  )
}

export default KanbanCustomPage;