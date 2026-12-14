import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { authConfig, cookieName } from "../../lib/auth/config";
import { KagimoClient, type Identity } from "../../lib/auth/oidc";
import SessionWatch from '../../components/session-watch';
export const dynamic = "force-dynamic";
export default async function Account() {
  let identity: Identity;
  try {
    const c = authConfig(process.env),
      v = (await cookies()).get(cookieName(c, "identity"))?.value;
    if (!v) throw Error();
    identity = await new KagimoClient(c).read(v);
    if (identity.companies.length !== 1) throw Error();
  } catch {
    redirect("/?login=required");
  }
  const company = identity.companies[0];
  return (
    <main className="account-page">
      <SessionWatch />
      <header className="account-header">
        <Link href="/workspace">
          <img src="/milqa-logo.svg" alt="milqa." width="110" />
        </Link>
        <span>アカウント</span>
        <Link className="account-back" href="/workspace">
          準備画面へ戻る →
        </Link>
      </header>
      <div className="account-content">
        <aside>
          <h1>アカウント</h1>
          <p>ご自身と会社の情報を確認できます。</p>
        </aside>
        <section className="card account-profile">
          <div className="panel-heading">
            <h2>登録情報</h2>
            <span>kagimo.で本人確認済み</span>
          </div>
          <dl className="account-details">
            <dt>会社</dt>
            <dd>{company.name}</dd>
            <dt>利用者</dt>
            <dd>{identity.name}</dd>
            <dt>メール</dt>
            <dd>{identity.email}</dd>
            <dt>権限</dt>
            <dd>
              {company.role === "owner"
                ? "管理者"
                : company.role === "editor"
                  ? "利用者"
                  : "閲覧担当"}
            </dd>
            <dt>本人確認</dt>
            <dd>多要素認証を確認済み</dd>
          </dl>
          <div className="account-footer"><Link className="secondary" href="/education">研修・訓練</Link>
            <Link className="primary" href="/workspace">
              準備画面へ
            </Link>
            <form action="/api/auth/logout" method="post">
              <button className="secondary">ログアウト</button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
