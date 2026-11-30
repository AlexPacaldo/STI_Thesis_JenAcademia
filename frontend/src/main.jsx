import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider} from "react-router-dom";
import App from "./App.jsx";
import { NotificationProvider } from "./components/NotificationContainer.jsx";
import { installAuthInterceptor } from "./utils/apiAuth.js";
import { clearStoredUser } from "./utils/sessionUser.js";
import "./index.css";

const Homepage = lazy(() => import("./pages/homepage.jsx"));
const Application = lazy(() => import("./pages/Application.jsx"));
const Login = lazy(() => import("./pages/login.jsx"));
const SetupAccount = lazy(() => import("./pages/SetupAccount.jsx"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword.jsx"));
const ResetPassword = lazy(() => import("./pages/ResetPassword.jsx"));
const Account = lazy(() => import("./pages/account.jsx"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard.jsx"));
const Dashboard = lazy(() => import("./pages/Dashboard.jsx"));
const AssignmentsDropbox = lazy(() => import("./pages/assignmentsDropbox.jsx"));
const Assignments = lazy(() => import("./pages/assignments.jsx"));
const Remarks = lazy(() => import("./pages/remarks.jsx"));
const BooksLessons = lazy(() => import("./pages/booksLessons.jsx"));
const BooksContent = lazy(() => import("./pages/booksContent.jsx"));
const StudentClassHistoryKid = lazy(() => import("./pages/StudentClassHistoryKid.jsx"));
const ContractReview = lazy(() => import("./pages/ContractReview.jsx"));
const PassRemarks = lazy(() => import("./pages/PassRemarks.jsx"));
const TeacherAssignment = lazy(() => import("./pages/teacherAssignment.jsx"));
const TeacherStudents = lazy(() => import("./pages/TeacherStudents.jsx"));
const TeacherBooksLessons = lazy(() => import("./pages/teacherBooksLessons.jsx"));
const Calendar = lazy(() => import("./pages/Calendar.jsx"));

// App entry point also mounts the router.
// eslint-disable-next-line react-refresh/only-export-components
function Page({ children }) {
  return <Suspense fallback={<div role="status" style={{ padding: 24 }}>Loading page…</div>}>{children}</Suspense>;
}

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,                 // layout (Header/Footer)
    children: [
      { index: true, element: <Page><Homepage /></Page> },  // renders at "/"
      { path: "apply", element: <Page><Application /></Page> },
      { path: "apply/student", element: <Page><Application role="student" /></Page> },
      { path: "apply/teacher", element: <Page><Application role="teacher" /></Page> },
      { path: "login", element: <Page><Login /></Page> },
      { path: "setup-account/:token", element: <Page><SetupAccount /></Page> },
      { path: "forgot-password", element: <Page><ForgotPassword /></Page> },
      { path: "reset-password/:token", element: <Page><ResetPassword /></Page> },
      // { path: "loginChoice", element: <LoginChoice /> },
      
      // in your router
      

      { path: "AdminDashboard", element: <Page><AdminDashboard /></Page> },

      { path: "account", element: <Page><Account /></Page> },
      
      { path: "StudentDashboard", element: <Page><Dashboard mode="student" /></Page> },
      
      { path: "assignmentsDropbox", element: <Page><AssignmentsDropbox /></Page> },
      { path: "assignments", element: <Page><Assignments /></Page> },
      { path: "remarks", element: <Page><Remarks /></Page> },
      { path: "classHistory", element: <Page><StudentClassHistoryKid /></Page> },
      { path: "ContractReview", element: <Page><ContractReview /></Page> },
      { path: "booksLessons", element: <Page><BooksLessons /></Page> },
      { path: "booksContent", element: <Page><BooksContent /></Page> },
      { path: "booksContent/:bookId", element: <Page><BooksContent mode="student" /></Page> },

      { path: "TeacherDashboard", element: <Page><Dashboard mode="teacher" /></Page> },
      {
        path: "Calendar",element: <Page><Calendar/></Page>},
      { path: "classroom/:classId", element: <Navigate to="/Calendar" replace /> },
      { path: "teacherClassHistory", element: <Page><StudentClassHistoryKid mode="teacher" /></Page> },
      { path: "PassRemarks", element: <Page><PassRemarks /></Page> },
      { path: "teacherStudents", element: <Page><TeacherStudents /></Page> },
      { path: "teacherAssignment", element: <Page><TeacherAssignment /></Page> },
      { path: "TeacherBooksLessons", element: <Page><TeacherBooksLessons /></Page> },
      { path: "teacherBooksLessons/:bookId", element: <Page><BooksContent mode="teacher" /></Page> },
      // Admin owns the book library: creates books, distributes them to teachers
      // and maintains their lessons.
      { path: "adminBooksContent/:bookId", element: <Page><BooksContent mode="admin" /></Page> },
      // add more pages here...
    ],
  },
]);

// Installed before the first render so no request can leave without the bearer
// token the protected routes now require.
//
// On a 401 the token has already been dropped by the interceptor; this clears
// the cached user and sends them to sign in again, instead of leaving them on a
// page whose every request will keep failing. The login route is excluded
// because it answers 401 for a wrong password, which is not an expired session
// - redirecting there would log the user out in the middle of signing in.
installAuthInterceptor({
  onUnauthorized: ({ code, message } = {}) => {
    if (window.location.pathname === "/login") return;
    if (code === "SESSION_REVOKED") {
      window.dispatchEvent(new CustomEvent("sessionRevoked", { detail: { message } }));
      return;
    }
    clearStoredUser();
    router.navigate("/login");
  },
});

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <NotificationProvider>
      <RouterProvider router={router} />
    </NotificationProvider>
  </React.StrictMode>
);
