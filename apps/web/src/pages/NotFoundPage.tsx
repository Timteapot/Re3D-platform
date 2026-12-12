import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <main className="page narrow-page">
      <div className="not-found">
        <p className="eyebrow">404</p>
        <h1 data-route-reveal="title">这个页面不存在</h1>
        <Link className="button primary" to="/">返回首页</Link>
      </div>
    </main>
  );
}
