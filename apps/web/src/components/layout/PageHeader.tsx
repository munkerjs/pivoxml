import Link from "next/link";

interface PageHeaderProps {
  title: string;
  parent?: string;
  parentHref?: string;
}

/** Title + breadcrumb row (Velzon `page-title-box` style). Plain markup (no
 * reactstrap/hooks) so it works in both server and client components. */
export default function PageHeader({
  title,
  parent = "Velocity",
  parentHref = "/dashboard",
}: PageHeaderProps) {
  return (
    <div className="row">
      <div className="col-12">
        <div className="page-title-box d-sm-flex align-items-center justify-content-between">
          <h4 className="mb-sm-0">{title}</h4>
          <div className="page-title-right">
            <ol className="breadcrumb m-0">
              <li className="breadcrumb-item">
                <Link href={parentHref}>{parent}</Link>
              </li>
              <li className="breadcrumb-item active">{title}</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
