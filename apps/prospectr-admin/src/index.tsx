import "@fontsource-variable/inter";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/jetbrains-mono";
import "./app.css";

import { Route, Router } from "@solidjs/router";
import { lazy, type ParentProps, Suspense } from "solid-js";
import { render } from "solid-js/web";
import { Shell } from "./components/Shell";
import { requestStepUp, StepUpDialog } from "./components/StepUp";
import { Toaster } from "./components/toast";
import { Loading } from "./components/ui";
import { setApiHandlers } from "./lib/api";
import { clearMe, loadMe } from "./lib/session";
import AcceptInvite from "./pages/AcceptInvite";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Inquiries = lazy(() => import("./pages/Inquiries"));
const Audits = lazy(() => import("./pages/Audits"));
const AuditDetail = lazy(() => import("./pages/AuditDetail"));
const Workers = lazy(() => import("./pages/Workers"));
const Team = lazy(() => import("./pages/Team"));
const AuditLog = lazy(() => import("./pages/AuditLog"));
const Compliance = lazy(() => import("./pages/Compliance"));
const Account = lazy(() => import("./pages/Account"));

// A dead session clears the profile; the shell then routes to the sign-in page.
setApiHandlers({ stepUp: requestStepUp, unauthenticated: clearMe });
void loadMe();

function Root(props: ParentProps) {
  return (
    <>
      <Suspense fallback={<Loading />}>{props.children}</Suspense>
      <StepUpDialog />
      <Toaster />
    </>
  );
}

function Signed(props: ParentProps) {
  return (
    <Shell>
      <Suspense fallback={<Loading />}>{props.children}</Suspense>
    </Shell>
  );
}

render(
  () => (
    <Router root={Root}>
      <Route path="/login" component={Login} />
      <Route path="/accept-invite" component={AcceptInvite} />
      <Route path="/" component={Signed}>
        <Route path="/" component={Dashboard} />
        <Route path="/inquiries" component={Inquiries} />
        <Route path="/audits" component={Audits} />
        <Route path="/audits/:id" component={AuditDetail} />
        <Route path="/workers" component={Workers} />
        <Route path="/team" component={Team} />
        <Route path="/audit-log" component={AuditLog} />
        <Route path="/compliance" component={Compliance} />
        <Route path="/account" component={Account} />
        <Route path="*" component={NotFound} />
      </Route>
    </Router>
  ),
  document.getElementById("root") as HTMLElement,
);
