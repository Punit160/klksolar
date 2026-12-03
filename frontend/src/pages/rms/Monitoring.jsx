import { Link } from "react-router-dom";
import { Card, Table } from "react-bootstrap";
import Layout from "../../layout/default";
import Block from "../../components/Block/Block";
import { useRms } from "../../data/RmsContext";
import { formatDate, formatNumber, workingState } from "../../data/rmsData";
import { DeviceBadge, PageHead, TablePager, usePaged, WorkingBadge } from "./bits";

function inverterLabel(plant) {
  const inverters = plant.inverters || [];
  if (!inverters.length) return "—";
  if (inverters.every((item) => item.status === "online")) return "online";
  if (inverters.every((item) => item.status !== "online")) return "offline";
  return "partial";
}

function Monitoring() {
  const { plants, live, reportDate, summaryFor, viewPlant } = useRms();
  const pager = usePaged(plants);

  return (
    <Layout title="Live monitoring" content="container">
      <PageHead
        title="Live monitoring"
        lead={live
          ? `Device status and generation for ${formatDate(reportDate)}. Open a plant for the full profile.`
          : `Showing the last saved readings for ${formatDate(reportDate)}. Open a plant for the full profile.`}
        trail={[{ label: "Live monitoring" }]}
      />
      <Block>
        <Card>
          <Card.Body>
            <div className="table-responsive">
              <Table hover className="rms-table align-middle">
                <thead>
                  <tr>
                    <th>Consumer ID</th>
                    <th className="rms-num">Capacity</th>
                    <th>DTU status</th>
                    <th>Inverter</th>
                    <th className="rms-num">Generation</th>
                    <th>Working</th>
                  </tr>
                </thead>
                <tbody>
                  {pager.rows.map((item) => {
                    const plant = viewPlant(item);
                    const summary = summaryFor(item);
                    const energy = summary.total_energy_kwh;
                    return (
                      <tr key={plant.consumer.consumer_id}>
                        <td>
                          <div className="rms-who">
                            <Link to={`/plants/${plant.consumer.consumer_id}`}>{plant.consumer.consumer_id}</Link>
                            <span>{plant.consumer.district_name}</span>
                          </div>
                        </td>
                        <td className="rms-num">{formatNumber(plant.installation.system_capacity_kw, 2)} kW</td>
                        <td><DeviceBadge status={plant.dtu?.status} /></td>
                        <td><DeviceBadge status={inverterLabel(plant) === "—" ? "" : inverterLabel(plant)} /></td>
                        <td className="rms-num">{energy > 0 ? `${formatNumber(energy, 2)} kWh` : "—"}</td>
                        <td><WorkingBadge state={workingState(plant, reportDate, summary)} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
            <TablePager pager={pager} />
          </Card.Body>
        </Card>
      </Block>
    </Layout>
  );
}

export default Monitoring;
