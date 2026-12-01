import axios from "axios";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import styles from "../assets/account.module.css";
import kid from "../assets/studentKid.module.css";
import pfp from "../assets/img/Navbar/user.jpg";
import LineConnectCard from "../components/LineConnectCard.jsx";
import { useNotification } from "../components/NotificationContainer.jsx";
import useLiveRefresh from "../hooks/useLiveRefresh.js";
import { describeStudentContract } from "../utils/contractExpiry.js";
import { clearStoredUser, readStoredUser, writeStoredUser } from "../utils/sessionUser.js";
import { formatTimezoneLabel, getTimezoneOptions, getUserTimezone, parseServerTimestamp } from "../utils/timezone.js";
import { API_BASE_URL } from "../utils/api.js";
import { AuthenticatedImage } from "../utils/authenticatedImage.jsx";
import { compressFileIfImage } from "../utils/imageCompression.js";
import ModalPortal from "../utils/ModalPortal.jsx";
import { ACCOUNT } from "../utils/studentCopy.js";
import PasswordInput from "../components/PasswordInput.jsx";
import { normalizePersonName, personNameError, MAX_NAME_LENGTH, PROFILE_PICTURE_ACCEPT, profilePictureFileError } from "../utils/profileValidation.js";

const API = API_BASE_URL;
const CROP_SIZE = 320;
const COUNTRY_OPTIONS = [
  "Australia",
  "Canada",
  "China",
  "India",
  "Indonesia",
  "Japan",
  "Malaysia",
  "Philippines",
  "Singapore",
  "South Korea",
  "Taiwan",
  "Thailand",
  "United Arab Emirates",
  "United Kingdom",
  "United States",
  "Vietnam",
  "Samoa",
];
const COUNTRY_TIMEZONES = {
  Australia: "Australia/Sydney",
  Canada: "America/Toronto",
  China: "Asia/Shanghai",
  India: "Asia/Kolkata",
  Indonesia: "Asia/Jakarta",
  Japan: "Asia/Tokyo",
  Malaysia: "Asia/Kuala_Lumpur",
  Philippines: "Asia/Manila",
  Singapore: "Asia/Singapore",
  "South Korea": "Asia/Seoul",
  Taiwan: "Asia/Taipei",
  Thailand: "Asia/Bangkok",
  "United Arab Emirates": "Asia/Dubai",
  "United Kingdom": "Europe/London",
  "United States": "America/New_York",
  Vietnam: "Asia/Ho_Chi_Minh",
  Samoa: "Pacific/Pago_Pago",
};
const TIMEZONE_OPTIONS = getTimezoneOptions();

function mapUser(u = {}) {
  return {
    id: u.id ?? u.user_id ?? null,
    firstName: u.firstName ?? u.first_name ?? "",
    lastName: u.lastName ?? u.last_name ?? "",
    email: u.email ?? "",
    country: u.country ?? "",
    birthDate: u.birthDate ?? u.birth_date ?? "",
    timezone: u.timezone ?? u.time_zone ?? "Asia/Manila",
    role: u.role ?? "student",
    status: u.status ?? "active",
    profileCompleted: !!(u.profileCompleted ?? u.profile_completed ?? false),
    passwordChanged: !!(u.passwordChanged ?? u.password_changed ?? false),
    studentSetupStatus: Number(u.studentSetupStatus ?? u.student_setup_status ?? 0),
    profileImageUrl: u.profileImageUrl ?? u.profile_image_url ?? "",
    assignedTeacherId: u.assignedTeacherId ?? u.assigned_teacher_id ?? null,
    createdAt: u.createdAt ?? u.created_at ?? null,
    roleDetails: u.roleDetails ?? u.role_details ?? {},
  };
}

function toStoredUser(user) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    profileCompleted: user.profileCompleted,
    passwordChanged: user.passwordChanged,
    studentSetupStatus: user.studentSetupStatus,
    profileImageUrl: user.profileImageUrl,
    assignedTeacherId: user.assignedTeacherId,
    timezone: user.timezone,
    courseId: user.courseId ?? null,
    stayLoggedIn: user.stayLoggedIn ?? false,
  };
}

function formFromUser(user) {
  return {
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    country: user.country,
    birthDate: normalizeDateInput(user.birthDate),
    timezone: user.timezone,
  };
}

function formatRole(role) {
  return role ? role.charAt(0).toUpperCase() + role.slice(1) : "User";
}

/**
 * Does this teacher teach children?
 *
 * Opt-out, so anything other than an explicit 0 or "0" means yes. That mirrors
 * teacherWillTeachChildren on the server rather than inventing a second reading
 * of the same column - and it means a teacher who never touched the setting sees
 * themselves as willing, which is what the database says about them.
 */
function readsAsTeachesChildren(value) {
  return !(value === 0 || value === "0" || value === false);
}

function formatValue(value, fallback = "Not set") {
  return value === null || value === undefined || value === "" ? fallback : value;
}

function normalizeDateInput(value) {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function calculateAge(birthDate) {
  if (!birthDate) return null;
  const birth = new Date(birthDate);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

/**
 * "2003-10-11" -> "11 October 2003".
 *
 * !! A birthday is not a date range and not a database value. It is a day
 * !! somebody was born, and it reads better in words.
 */
function formatBirthday(value) {
  if (!value) return "";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatAccountDate(value, timezone) {
  if (!value) return "Not available";
  // created_at is a CURRENT_TIMESTAMP column: UTC, not local wall-clock.
  const date = parseServerTimestamp(value);
  if (!date) return "Not available";
  return date.toLocaleDateString("en-US", { timeZone: getUserTimezone({ timezone }) });
}

function isCompleteUser(user) {
  return Boolean(user?.profileCompleted);
}

export default function Account() {
  const navigate = useNavigate();
  const { notify } = useNotification() || {};
  const fileInputRef = useRef(null);
  const lineSetupRequiredRef = useRef(false);
  const cropImageRef = useRef(null);
  const cameraVideoRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, baseX: 0, baseY: 0 });
  const cameraStreamRef = useRef(null);
  const [user, setUser] = useState(() => {
    const stored = readStoredUser();
    return stored ? mapUser(stored) : null;
  });
  const [nameErrors, setNameErrors] = useState({});
  const [pictureError, setPictureError] = useState("");
  const [isProfileIncomplete, setIsProfileIncomplete] = useState(false);
  const [firstSetupStep, setFirstSetupStep] = useState(0);
  const [studentSetupStep, setStudentSetupStep] = useState(null);
  const [firstSetupFinished, setFirstSetupFinished] = useState(false);
  const [lineSetupRequired, setLineSetupRequired] = useState(false);
  const [lineCheckError, setLineCheckError] = useState("");
  const [lineCheckAttempt, setLineCheckAttempt] = useState(0);
  // LINE reminders are a student-only feature. Teachers and admins don't use
  // them, so LINE never gates their onboarding or their Account page.
  const isStudent = user?.role === "student";
  const lineApplies = isStudent;
  const [lineState, setLineState] = useState({ loading: true, linked: false, usable: false });
  const [form, setForm] = useState(() => user ? formFromUser(user) : {
    firstName: "",
    lastName: "",
    email: "",
    country: "",
    birthDate: "",
    timezone: "Asia/Manila",
  });
  const [profileEditing, setProfileEditing] = useState(false);
  const [passwordEditing, setPasswordEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pictureUploading, setPictureUploading] = useState(false);
  const [pwd, setPwd] = useState({ current: "", next: "", confirm: "" });
  const [detailsPassword, setDetailsPassword] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [cropModal, setCropModal] = useState(null);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [crop, setCrop] = useState({ x: 0, y: 0, zoom: 1 });
  const [cropImageSize, setCropImageSize] = useState({ width: 0, height: 0 });
  const storedUser = useMemo(() => {
    const stored = readStoredUser();
    return stored ? mapUser(stored) : null;
  }, []);

  const details = user?.roleDetails || {};
  // The first sign-in renders its own inline forms. The dialogs below belong
  // to the finished Account page, so they must not open over the wizard.
  const firstSetupActive =
    Boolean(user) &&
    (isProfileIncomplete || firstSetupFinished || (isStudent && lineSetupRequired)) &&
    ["student", "teacher", "admin"].includes(user.role);
  const editDialogOpen = !firstSetupActive && (profileEditing || passwordEditing);
  // Kept by identity: the LINE card reports on every status change, and a new
  // object each time would re-render the wizard a few times per poll.
  const handleLineState = useCallback((next) => {
    setLineState((current) =>
      current.loading === next.loading &&
      current.linked === next.linked &&
      current.usable === next.usable
        ? current
        : next
    );
    if (isStudent && next.linked && lineSetupRequiredRef.current) {
      lineSetupRequiredRef.current = false;
      setLineSetupRequired(false);
      if (isProfileIncomplete) {
        setFirstSetupStep(2);
      } else {
        setFirstSetupFinished(true);
      }
    }
  }, [isProfileIncomplete, isStudent]);
  const lineReady = (lineApplies || user?.studentSetupStatus === 1) ? lineState.linked : true;
  // The contract summary the student sees on their own page.
  //
  // Two limits, not one: classes and time. Classes can be plentiful while the
  // contract is nearly over, so the deadline is shown on its own rather than
  // implied by the remaining count.
  //
  // The status/date decision lives in contractExpiry.js rather than here, so
  // the cancelled and expired cases are decided in one tested place instead of
  // once per page that needs to answer the question.
  const contract = useMemo(
    () =>
      describeStudentContract({
        packageId: details.package_id,
        status: details.package_status,
        expiresAt: details.package_expires_at,
        totalClasses: details.total_classes,
        classesUsed: details.classes_used,
        classesLeft: details.classes_left,
      }),
    [
      details.package_id, details.package_status, details.package_expires_at,
      details.total_classes, details.classes_used, details.classes_left,
    ]
  );
  // Seeded from the profile so the control reflects the stored value. Kept as
  // local state because it saves on change rather than through Save Changes -
  // it is a statement about what work you will take, not a profile field, and
  // folding it into the generic profile save would let a teacher change it
  // without meaning to.
  const [teachesChildren, setTeachesChildren] = useState(true);
  const [childrenSaving, setChildrenSaving] = useState(false);

  useEffect(() => {
    if (user?.role === "teacher") {
      setTeachesChildren(readsAsTeachesChildren(details.teaches_children));
    }
  }, [user?.role, details.teaches_children]);

  async function saveTeachesChildren(next) {
    const previous = teachesChildren;
    setTeachesChildren(next);
    setChildrenSaving(true);
    try {
      await axios.patch(`${API}/api/teacher/teaches-children`, { teachesChildren: next });
      notify(
        next
          ? "Saved. You can now be matched with students of any age."
          : "Saved. You will no longer be recommended for students under 13.",
        "success"
      );
    } catch (err) {
      // Put it back. Showing a setting that did not persist is worse than an
      // error message - the teacher would believe students under 13 were being
      // kept away from them when they were not.
      setTeachesChildren(previous);
      notify(err?.response?.data?.message || "Could not save that preference.", "error");
    } finally {
      setChildrenSaving(false);
    }
  }
  const fullName = `${form.firstName || ""} ${form.lastName || ""}`.trim() || "Account";
  const age = calculateAge(form.birthDate);
  const completionItems = useMemo(() => ([
    { label: "Profile picture", complete: Boolean(user?.profileImageUrl) },
  ]), [user?.profileImageUrl]);
  const cropPreviewStyle = useMemo(() => {
    if (!cropImageSize.width || !cropImageSize.height) return {};
    const baseScale = Math.max(CROP_SIZE / cropImageSize.width, CROP_SIZE / cropImageSize.height);
    const scale = baseScale * crop.zoom;
    const width = cropImageSize.width * scale;
    const height = cropImageSize.height * scale;

    return {
      width: `${width}px`,
      height: `${height}px`,
      transform: `translate(${(CROP_SIZE - width) / 2 + crop.x}px, ${(CROP_SIZE - height) / 2 + crop.y}px)`,
    };
  }, [crop.x, crop.y, crop.zoom, cropImageSize.height, cropImageSize.width]);

  function clampCropPosition({ x, y, zoom }) {
    if (!cropImageSize.width || !cropImageSize.height) return { x, y, zoom };

    const baseScale = Math.max(CROP_SIZE / cropImageSize.width, CROP_SIZE / cropImageSize.height);
    const scale = baseScale * zoom;
    const width = cropImageSize.width * scale;
    const height = cropImageSize.height * scale;
    const minX = (CROP_SIZE - width) / 2;
    const maxX = (width - CROP_SIZE) / 2;
    const minY = (CROP_SIZE - height) / 2;
    const maxY = (height - CROP_SIZE) / 2;

    return {
      x: Math.min(maxX, Math.max(minX, x)),
      y: Math.min(maxY, Math.max(minY, y)),
      zoom,
    };
  }

  useEffect(() => {
    if (!cropImageSize.width || !cropImageSize.height) return;
    setCrop((current) => {
      const bounded = clampCropPosition(current);
      if (bounded.x === current.x && bounded.y === current.y && bounded.zoom === current.zoom) {
        return current;
      }
      return bounded;
    });
  }, [cropImageSize.width, cropImageSize.height]);

  async function loadUser(userId) {
    const res = await axios.get(`${API}/api/users/${userId}`);
    const refreshed = mapUser(res.data?.user ?? res.data);
    // A profile refresh must preserve the sign-in preference stored on login.
    refreshed.stayLoggedIn = readStoredUser()?.stayLoggedIn ?? false;
    refreshed.profileCompleted = isCompleteUser(refreshed);
    setUser(refreshed);
    setForm(formFromUser(refreshed));
    setIsProfileIncomplete(!refreshed.profileCompleted);
    if (!refreshed.profileCompleted) {
      setProfileEditing(true);
      setPasswordEditing(false);
      setFirstSetupStep(refreshed.profileImageUrl ? 1 : 0);
      if (refreshed.studentSetupStatus === 1) setStudentSetupStep(current => current ?? (refreshed.passwordChanged ? 1 : 0));
    } else {
      setProfileEditing(false);
      setPasswordEditing(false);
    }
    writeStoredUser(toStoredUser(refreshed));
    window.dispatchEvent(new CustomEvent("userProfileUpdated", { detail: refreshed }));
    return refreshed;
  }

  const refreshAssignedTeacher = useCallback(async () => {
    if (!user?.id || user.role !== "student") return;

    const response = await axios.get(`${API}/api/users/${user.id}`);
    const refreshed = mapUser(response.data?.user ?? response.data);
    const nextRoleDetails = refreshed.roleDetails || {};
    const teacherChanged =
      String(user.assignedTeacherId ?? "") !== String(refreshed.assignedTeacherId ?? "") ||
      user.roleDetails?.teacher_first_name !== nextRoleDetails.teacher_first_name ||
      user.roleDetails?.teacher_last_name !== nextRoleDetails.teacher_last_name;

    if (!teacherChanged) return;

    setUser((current) => {
      if (!current || String(current.id) !== String(user.id)) return current;
      return {
        ...current,
        assignedTeacherId: refreshed.assignedTeacherId,
        roleDetails: nextRoleDetails,
      };
    });

    const stored = readStoredUser();
    if (stored && String(stored.id) === String(user.id)) {
      writeStoredUser({ ...stored, assignedTeacherId: refreshed.assignedTeacherId });
    }
  }, [
    user?.id,
    user?.role,
    user?.assignedTeacherId,
    user?.roleDetails?.teacher_first_name,
    user?.roleDetails?.teacher_last_name,
  ]);

  useLiveRefresh(refreshAssignedTeacher, {
    enabled: Boolean(user?.id && user.role === "student"),
  });

  useEffect(() => {
    if (!storedUser?.id) {
      navigate("/login", { replace: true });
      return;
    }

    const mapped = { ...storedUser, profileCompleted: isCompleteUser(storedUser) };
    setUser(mapped);
    setForm(formFromUser(mapped));
    setIsProfileIncomplete(!mapped.profileCompleted);
    if (!mapped.profileCompleted) {
      setProfileEditing(true);
      setPasswordEditing(false);
      setFirstSetupStep(mapped.profileImageUrl ? 1 : 0);
    }

    loadUser(mapped.id).catch(() => {
      console.warn("Could not fetch user; using local data.");
    });
  }, [navigate, storedUser]);

  useEffect(() => {
    if (!user?.id || user.role !== "student" || (user.studentSetupStatus === 1 && !user.passwordChanged)) return undefined;
    let ignore = false;
    setLineCheckError("");
    setLineState({ loading: true, linked: false, usable: false });

    axios.get(`${API}/api/users/${user.id}/line`, { timeout: 15000 })
      .then((response) => {
        if (ignore) return;
        const linked = Boolean(response.data?.linked);
        setLineState({
          loading: false,
          linked,
          usable: Boolean(response.data?.configured && response.data?.webhookConfigured),
        });
        const setupRequired = Boolean(response.data?.setupRequired);
        lineSetupRequiredRef.current = setupRequired;
        setLineSetupRequired(setupRequired);
        if (setupRequired && user.profileCompleted) {
          setFirstSetupStep(user.profileImageUrl ? 1 : 0);
          setFirstSetupFinished(false);
        }
      })
      .catch((error) => {
        if (ignore) return;
        console.error("Could not check the student's LINE setup:", error);
        setLineCheckError("We could not check LINE. Check your internet, then try again.");
        setLineState({ loading: false, linked: false, usable: false });
        setFirstSetupFinished(false);
      });

    return () => {
      ignore = true;
    };
  }, [user?.id, user?.role, user?.profileCompleted, user?.profileImageUrl, user?.studentSetupStatus, user?.passwordChanged, lineCheckAttempt]);

  useEffect(() => {
    return () => {
      if (cropModal?.src) URL.revokeObjectURL(cropModal.src);
    };
  }, [cropModal?.src]);

  // A dialog over a page that can still scroll under it feels broken on a
  // phone: the backdrop stays still while the card behind it slides away.
  useEffect(() => {
    if (!editDialogOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [editDialogOpen]);

  useEffect(() => {
    if (!cameraOpen) return undefined;

    let cancelled = false;
    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        notify("Camera is not available in this browser.", "error");
        setCameraOpen(false);
        return;
      }

      setCameraStarting(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        cameraStreamRef.current = stream;
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          await cameraVideoRef.current.play();
        }
      } catch {
        notify("Could not open the camera. Please allow camera access or upload a file instead.", "error");
        setCameraOpen(false);
      } finally {
        if (!cancelled) setCameraStarting(false);
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
      }
    };
  }, [cameraOpen, notify]);

  function handleLogout() {
    setConfirmAction({
      type: "logout",
      title: "Log out?",
      message: "Are you sure you want to log out?",
      confirmLabel: "Log Out",
    });
  }

  function performLogout() {
    clearStoredUser();
    window.location.href = "/";
  }

  function closeConfirmAction() {
    setConfirmAction(null);
  }

  function requestSaveProfile() {
    setConfirmAction({
      type: "save-profile",
      title: isProfileIncomplete ? "Save your details?" : "Save profile changes?",
      message: isProfileIncomplete
        ? "Check your time zone, then save."
        : "Are you sure you want to save the profile changes?",
      confirmLabel: isProfileIncomplete ? "Save my details" : "Save Changes",
    });
  }

  function requestSavePicture() {
    setConfirmAction({
      type: "save-picture",
      title: "Save profile picture?",
      message: "Are you sure you want to save this profile picture?",
      confirmLabel: "Save Picture",
    });
  }

  function requestSavePassword() {
    setConfirmAction({
      type: "save-password",
      title: "Update password?",
      message: "Are you sure you want to update your password?",
      confirmLabel: "Update Password",
    });
  }

  function validateProfileNames() {
    const errors = {
      firstName: personNameError(form.firstName, "First name", true),
      lastName: personNameError(form.lastName, "Last name"),
    };
    setNameErrors(errors);
    return !errors.firstName && !errors.lastName;
  }

  async function saveProfileConfirmed() {
    if (!validateProfileNames()) return;
    setSaving(true);
    try {
      // !! Email is not sent. The server refuses to write it from this route,
      // !! and sending it anyway would suggest the form still owns it.
      const { email: _lockedEmail, ...editable } = form;
      await axios.put(`${API}/api/users/${user.id}`, {
        ...editable,
        firstName: normalizePersonName(editable.firstName),
        lastName: normalizePersonName(editable.lastName),
        currentPassword: detailsPassword,
      });
      setDetailsPassword("");
      const updated = await loadUser(user.id);
      setProfileEditing(!updated.profileCompleted);
      notify("Profile updated successfully.", "success");

      if (updated.profileCompleted && isProfileIncomplete) {
        if (isStudent && !lineState.linked) {
          setFirstSetupStep(1);
          setFirstSetupFinished(false);
        } else {
          setFirstSetupFinished(true);
        }
      }
    } catch (err) {
      if (err?.response?.data?.code === "INCORRECT_PASSWORD") setDetailsPassword("");
      if (err?.response?.data?.errors) setNameErrors(err.response.data.errors);
      notify(err?.response?.data?.message || "Could not update profile.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function performConfirmAction() {
    if (!confirmAction) return;
    if (confirmAction.type === "logout") {
      performLogout();
      return;
    }
    if (confirmAction.type === "save-profile") {
      await saveProfileConfirmed();
    }
    if (confirmAction.type === "save-picture") {
      saveCroppedProfilePicture();
    }
    if (confirmAction.type === "save-password") {
      await savePasswordConfirmed();
    }
    closeConfirmAction();
  }

  function onChange(e) {
    const { name, value } = e.target;
    if (name === "firstName" || name === "lastName") {
      setNameErrors(current => ({ ...current, [name]: personNameError(value,
        name === "firstName" ? "First name" : "Last name", name === "firstName") }));
    }
    setForm((current) => {
      if (name === "country") {
        return {
          ...current,
          country: value,
          timezone: COUNTRY_TIMEZONES[value] || current.timezone,
        };
      }

      return { ...current, [name]: value };
    });
  }

  function autoDetectTimezone() {
    if (!profileEditing) return;

    const detectedTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!detectedTimezone) {
      notify("Could not detect your timezone in this browser.", "error");
      return;
    }

    setForm((current) => ({
      ...current,
      timezone: detectedTimezone,
    }));
    notify(`Detected timezone: ${formatTimezoneLabel(detectedTimezone)}`, "success");
  }

  function cancelProfileEdit() {
    if (user) setForm(formFromUser(user));
    setDetailsPassword("");
    setNameErrors({});
    setProfileEditing(isProfileIncomplete);
  }

  function cancelPasswordEdit() {
    setPwd({ current: "", next: "", confirm: "" });
    setPasswordEditing(isProfileIncomplete && !user?.passwordChanged);
  }

  function closeCropModal() {
    if (cropModal?.src) URL.revokeObjectURL(cropModal.src);
    setCropModal(null);
    setCrop({ x: 0, y: 0, zoom: 1 });
    setCropImageSize({ width: 0, height: 0 });
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function saveProfile(e) {
    e.preventDefault();

    if (!profileEditing) {
      setProfileEditing(true);
      return;
    }

    if (!validateProfileNames()) return;

    // !! LINE reminders are student-only. A teacher or admin can save their
    // !! details without ever linking LINE, so don't send them back to a step
    // !! that doesn't exist for them.
    if (lineApplies && (isProfileIncomplete || lineSetupRequired) && !lineState.linked) {
      setFirstSetupStep(1);
      notify("Connect LINE first so we can send your class reminders.", "error");
      return;
    }

    // !! The password is checked here so the confirm dialog is not opened for
    // !! a save that cannot succeed. The server checks it again; this copy is
    // !! for the person filling the form in, not for security.
    if (!detailsPassword.trim()) {
      notify("Enter your password to save your details.", "error");
      return;
    }

    if (!confirmAction || confirmAction.type !== "save-profile") {
      requestSaveProfile();
      return;
    }
  }

  function chooseProfilePicture() {
    setAvatarMenuOpen(false);
    fileInputRef.current?.click();
  }

  function takeProfilePicture() {
    setAvatarMenuOpen(false);
    setCameraOpen(true);
  }

  function closeCameraModal() {
    setCameraOpen(false);
  }

  function captureProfilePicture() {
    const video = cameraVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      notify("Camera is still starting. Please try again.", "error");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const photo = typeof File === "function"
        ? new File([blob], "camera-profile-picture.png", { type: "image/png" })
        : blob;
      closeCameraModal();
      handleProfileFile(photo);
    }, "image/png", 0.95);
  }

  function handleProfileFile(file) {
    if (!file) return;
    const error = profilePictureFileError(file);
    setPictureError(error);
    if (error) {
      notify(error, "error");
      return;
    }
    if (cropModal?.src) URL.revokeObjectURL(cropModal.src);
    setCropImageSize({ width: 0, height: 0 });
    setCropModal({
      src: URL.createObjectURL(file),
      fileName: file.name || "profile-picture.png",
    });
    setCrop({ x: 0, y: 0, zoom: 1 });
  }

  async function uploadProfilePicture(file) {
    if (!file || !user?.id) return;
    const payload = new FormData();
    setPictureUploading(true);

    try {
      const uploadFile = await compressFileIfImage(
        file instanceof File ? file : new File([file], "profile-picture.png", { type: file.type || "image/png" }),
        { maxDimension: 512, quality: 0.88 }
      );
      payload.append("profile_picture", uploadFile, uploadFile.name || "profile-picture.webp");
      await axios.post(`${API}/api/users/${user.id}/profile-picture`, payload, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const nextUser = await loadUser(user.id);
      setPictureError("");
      notify("Profile picture updated.", "success");
      closeCropModal();
      if (isProfileIncomplete) setFirstSetupStep(1);
      if (nextUser.profileCompleted && isProfileIncomplete) {
        if (isStudent && !lineState.linked) {
          setFirstSetupFinished(false);
          setFirstSetupStep(1);
        } else {
          setFirstSetupFinished(true);
        }
      }
    } catch (err) {
      const error = err?.response?.data?.message || err?.message || "Could not upload profile picture.";
      setPictureError(error);
      notify(error, "error");
    } finally {
      setPictureUploading(false);
    }
  }

  function saveCroppedProfilePicture() {
    const image = cropImageRef.current;
    if (!image || !cropImageSize.width || !cropImageSize.height) return;

    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    const baseScale = Math.max(CROP_SIZE / cropImageSize.width, CROP_SIZE / cropImageSize.height);
    const scale = baseScale * crop.zoom;
    const drawWidth = cropImageSize.width * scale;
    const drawHeight = cropImageSize.height * scale;
    const displayX = (CROP_SIZE - drawWidth) / 2 + crop.x;
    const displayY = (CROP_SIZE - drawHeight) / 2 + crop.y;
    const outputScale = canvas.width / CROP_SIZE;

    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      image,
      displayX * outputScale,
      displayY * outputScale,
      drawWidth * outputScale,
      drawHeight * outputScale
    );

    canvas.toBlob((blob) => {
      if (!blob) return;
      uploadProfilePicture(blob);
    }, "image/png", 0.95);
  }

  async function setStudentInitialPassword(event) {
    event.preventDefault();
    if (pwd.next.length < 8 || new TextEncoder().encode(pwd.next).length > 72) { notify('Use at least 8 characters and no more than 72 UTF-8 bytes.', 'error'); return; }
    if (pwd.next !== pwd.confirm) { notify('The new passwords do not match.', 'error'); return; }
    setPwdSaving(true);
    try {
      await axios.put(`${API}/api/users/${user.id}/initial-password`, { next: pwd.next });
      setPwd({ current: '', next: '', confirm: '' });
      await loadUser(user.id);
      setStudentSetupStep(1);
      notify('Password updated.', 'success');
    } catch (err) { notify(err?.response?.data?.message || 'Could not update your password.', 'error'); }
    finally { setPwdSaving(false); }
  }

  async function finishStudentSetup() {
    setSaving(true);
    try {
      await axios.post(`${API}/api/users/${user.id}/student-setup`);
      await loadUser(user.id);
      setFirstSetupFinished(true);
    } catch (err) { notify(err?.response?.data?.message || 'Could not finish setup.', 'error'); }
    finally { setSaving(false); }
  }

  function renderStudentInitialSetup() {
    const step = studentSetupStep ?? (user.passwordChanged ? 1 : 0);
    const activeStep = step === 0 && !user.passwordChanged ? 0 : user.role === 'teacher' || step < 2 ? 1 : 2;
    const titles = user.role === 'teacher' ? ['Set your password', 'Add a profile picture'] : ['Set your password', 'Add a profile picture', 'Connect LINE'];
    const icons = ['bi-key', 'bi-person-circle', 'bi-chat-dots'];
    return (
      <section className={`${styles.firstSetupCard} ${styles.studentSetupCard}`} aria-labelledby="student-setup-title">
        <div className={styles.studentSetupBrand}>JEN ACADEMIA <span>/</span> ACCOUNT SETUP</div>
        <div className={styles.studentSetupProgress} aria-label={`Step ${activeStep + 1} of ${titles.length}`}>
          {titles.map((title, index) => <div key={title} className={`${styles.studentSetupProgressItem} ${index <= activeStep ? styles.studentSetupProgressActive : ''}`}><span>{index < activeStep ? <i className="bi bi-check2" aria-hidden="true" /> : index + 1}</span><small>{index === 0 ? 'Password' : index === 1 ? 'Picture' : 'LINE'}</small></div>)}
        </div>
        <div className={styles.studentSetupIcon}><i className={`bi ${icons[activeStep]}`} aria-hidden="true" /></div>
        <p className={styles.firstSetupStep}>Step {activeStep + 1} of {titles.length}</p>
        <h1 id="student-setup-title">{titles[activeStep]}</h1>
        {activeStep === 0 ? <>
          <p>Choose a new password for your account. You will use it the next time you sign in.</p>
          <form className={`${styles.firstSetupForm} ${styles.studentSetupForm}`} onSubmit={setStudentInitialPassword}>
            <small><span className={styles.requiredMark} aria-hidden="true">*</span> Required</small>
            <label><span>New password <span className={styles.requiredMark} aria-hidden="true">*</span></span><PasswordInput label="new password" value={pwd.next} onChange={e => setPwd({...pwd, next:e.target.value})} autoComplete="new-password" required /><small>Use at least 8 characters.</small></label>
            <label><span>Confirm new password <span className={styles.requiredMark} aria-hidden="true">*</span></span><PasswordInput label="confirm new password" value={pwd.confirm} onChange={e => setPwd({...pwd, confirm:e.target.value})} autoComplete="new-password" required /></label>
            <button className={styles.firstSetupPrimary} disabled={pwdSaving}>{pwdSaving ? 'Saving...' : 'Set password'}</button>
          </form>
        </> : activeStep === 1 ? <>
          <p>This is optional. You can add or change your picture later.</p>
          <div className={styles.studentSetupPicture}>{user.profileImageUrl ? <AuthenticatedImage className={styles.firstSetupAvatar} src={user.profileImageUrl} alt="Your profile" /> : <i className="bi bi-person" aria-hidden="true" />}</div>
          <div className={`${styles.firstSetupActions} ${styles.studentSetupActions}`}><button type="button" className={styles.firstSetupSecondary} onClick={chooseProfilePicture} disabled={pictureUploading || saving}>{user.profileImageUrl ? 'Change picture' : 'Choose picture'}</button><button type="button" className={styles.firstSetupPrimary} disabled={pictureUploading || saving} onClick={user.role === 'teacher' ? finishStudentSetup : () => setStudentSetupStep(2)}>{saving ? 'Finishing...' : user.role === 'teacher' ? (user.profileImageUrl ? 'Finish setup' : 'Skip and finish') : user.profileImageUrl ? 'Continue' : 'Skip for now'}</button></div>
          {pictureUploading && <p role="status">Saving your picture...</p>}
        </> : <>
          <p>Connect LINE to receive class reminders.</p>
          <div className={styles.studentSetupLine}><LineConnectCard userId={user.id} required showHeader={false} onStateChange={handleLineState} /></div>
          <div className={`${styles.firstSetupActions} ${styles.studentSetupActions}`}><button type="button" className={styles.firstSetupSecondary} onClick={() => setStudentSetupStep(1)}>Back</button><button type="button" className={styles.firstSetupPrimary} disabled={!lineReady || saving} onClick={finishStudentSetup}>{saving ? 'Finishing...' : 'Finish setup'}</button></div>
        </>}
      </section>
    );
  }

  function renderFirstProfileSetup() {
    const dashboardPath = user.role === "admin"
      ? "/AdminDashboard"
      : user.role === "teacher"
        ? "/TeacherDashboard"
        : "/StudentDashboard";
    const firstName = form.firstName || (isStudent ? "friend" : "there");
    const lineOnlySetup = isStudent && !isProfileIncomplete;
    const totalSteps = lineOnlySetup ? 1 : isStudent ? 3 : 2;
    const progressStep = lineOnlySetup ? 0 : firstSetupStep;
    let lineNextLabel = "Next";
    if (lineState.loading) lineNextLabel = "Checking…";
    else if (!lineState.linked) lineNextLabel = "Connect LINE first";

    if (firstSetupFinished) {
      return (
        <section className={styles.firstSetupCard} aria-labelledby="first-setup-ready">
          <span className={styles.firstSetupIcon} aria-hidden="true"><i className="bi bi-check-circle" /></span>
          <p className={styles.firstSetupStep}>All done!</p>
          <h1 id="first-setup-ready">You’re ready, {firstName}!</h1>
          <p>
            {isStudent && lineState.linked
              ? "Your account is ready, and LINE is connected. "
              : "Your account is ready. "}
            {isStudent
              ? "Let’s go to Home and take a little tour."
              : "You can head to your dashboard whenever you’re ready."}
          </p>
          <button type="button" className={styles.firstSetupPrimary} onClick={() => navigate(dashboardPath)}>
            Go to Home
          </button>
        </section>
      );
    }

    return (
      <section className={styles.firstSetupCard} aria-labelledby="first-setup-title">
        {!lineOnlySetup && (
          <div className={styles.firstSetupProgress} aria-label={`Step ${progressStep + 1} of ${totalSteps}`}>
            <span className={progressStep === 0 ? styles.firstSetupCurrent : styles.firstSetupDone}>
              {progressStep > 0 ? <i className="bi bi-check2" aria-hidden="true" /> : "1"}
            </span>
            {totalSteps > 1 && <i />}
            <span
              className={
                progressStep === 1
                  ? styles.firstSetupCurrent
                  : progressStep > 1
                    ? styles.firstSetupDone
                    : ""
              }
            >
              {progressStep > 1 ? <i className="bi bi-check2" aria-hidden="true" /> : "2"}
            </span>
            {isStudent && (
              <>
                <i />
                <span className={progressStep === 2 ? styles.firstSetupCurrent : ""}>3</span>
              </>
            )}
          </div>
        )}
        <p className={styles.firstSetupStep}>
          {lineOnlySetup ? "One last step" : "Let’s get your account ready"}
        </p>
        <h1 id="first-setup-title">
          {lineOnlySetup ? `Let’s connect LINE, ${firstName}!` : `Hi, ${firstName}!`}
        </h1>

        {firstSetupStep === 0 && !lineOnlySetup ? (
          <div className={styles.firstSetupContent}>
            <span className={styles.firstSetupIcon} aria-hidden="true"><i className="bi bi-camera" /></span>
            <h2>First, add your picture</h2>
            <p>
              {isStudent
                ? "Choose a picture so your teacher and classmates know it’s you."
                : user.role === "teacher"
                  ? "Choose a picture so your students and team know it’s you. Your name and time zone are the only other profile details we need."
                  : "Choose a picture so your school team can recognize you. Your name and time zone are the only other profile details we need."}
            </p>
            {user.profileImageUrl && (
              <AuthenticatedImage
                className={styles.firstSetupAvatar}
                src={user.profileImageUrl}
                alt="Your profile"
              />
            )}
            <button
              type="button"
              className={styles.firstSetupPrimary}
              onClick={chooseProfilePicture}
              disabled={pictureUploading}
            >
              {user.profileImageUrl ? "Choose a different picture" : "Choose a picture"}
            </button>
            {pictureUploading && <p role="status">Saving your picture...</p>}
          </div>
        ) : isStudent && (lineOnlySetup || firstSetupStep === 1) ? (
          <div className={styles.firstSetupContent}>
            <span className={styles.firstSetupIcon} aria-hidden="true"><i className="bi bi-chat-dots" /></span>
            <h2>Connect LINE</h2>
            <p>
              Follow the pictures. Ask a grown-up to help if you need it.
            </p>
            <LineConnectCard
              userId={user.id}
              required
              showHeader={false}
              onStateChange={handleLineState}
            />
            <div className={styles.firstSetupActions}>
              {!lineOnlySetup && (
                <button
                  type="button"
                  className={styles.firstSetupSecondary}
                  onClick={() => setFirstSetupStep(0)}
                >
                  Back
                </button>
              )}
              <button
                type="button"
                className={styles.firstSetupPrimary}
                onClick={() => {
                  if (isProfileIncomplete) {
                    setFirstSetupStep(2);
                  } else {
                    setFirstSetupFinished(true);
                  }
                }}
                disabled={!lineReady}
              >
                {lineState.linked && !isProfileIncomplete ? "Finish setup" : lineNextLabel}
              </button>
            </div>
          </div>
        ) : (
          <form className={styles.firstSetupForm} onSubmit={saveProfile}>
            <span className={styles.firstSetupIcon} aria-hidden="true">
              <i className={`bi ${isStudent ? "bi-mortarboard" : user.role === "teacher" ? "bi-book" : "bi-building"}`} />
            </span>
            <h2>Now, check your name and time zone</h2>
            <label>
              <span>Your first name</span>
              <input name="firstName" value={form.firstName} onChange={onChange} required
                maxLength={MAX_NAME_LENGTH} autoComplete="given-name" aria-invalid={Boolean(nameErrors.firstName)}
                aria-describedby={nameErrors.firstName ? "setup-first-name-error" : undefined} />
              {nameErrors.firstName && <span id="setup-first-name-error" className={styles.fieldError} role="alert">{nameErrors.firstName}</span>}
            </label>
            <label>
              <span>Your last name (optional)</span>
              <input name="lastName" value={form.lastName} onChange={onChange}
                maxLength={MAX_NAME_LENGTH} autoComplete="family-name" aria-invalid={Boolean(nameErrors.lastName)}
                aria-describedby={nameErrors.lastName ? "setup-last-name-error" : undefined} />
              {nameErrors.lastName && <span id="setup-last-name-error" className={styles.fieldError} role="alert">{nameErrors.lastName}</span>}
            </label>
            <label>
              <span>Time zone</span>
              <select name="timezone" value={form.timezone} onChange={onChange} required>
                {form.timezone && !TIMEZONE_OPTIONS.includes(form.timezone) && (
                  <option value={form.timezone}>{formatTimezoneLabel(form.timezone)}</option>
                )}
                {TIMEZONE_OPTIONS.map((timezone) => (
                  <option key={timezone} value={timezone}>{formatTimezoneLabel(timezone)}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Your password</span>
              <PasswordInput
                label="current password"
                value={detailsPassword}
                onChange={(event) => setDetailsPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              <small>We need it to save your details safely.</small>
            </label>
            <div className={styles.firstSetupActions}>
              <button type="button" className={styles.firstSetupSecondary} onClick={() => setFirstSetupStep(isStudent ? 1 : 0)}>
                Back
              </button>
              <button type="submit" className={styles.firstSetupPrimary} disabled={saving}>
                {saving ? "Saving..." : "Save my details"}
              </button>
            </div>
          </form>
        )}
      </section>
    );
  }

  function startCropDrag(e) {
    e.preventDefault();
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      baseX: crop.x,
      baseY: crop.y,
    };
  }

  function moveCropDrag(e) {
    if (!dragRef.current.active) return;
    setCrop((current) => clampCropPosition({
      ...current,
      x: dragRef.current.baseX + e.clientX - dragRef.current.startX,
      y: dragRef.current.baseY + e.clientY - dragRef.current.startY,
    }));
  }

  function endCropDrag() {
    dragRef.current.active = false;
  }

  async function changePassword(e) {
    e.preventDefault();

    if (!passwordEditing) {
      setPasswordEditing(true);
      return;
    }

    if (pwd.next.length < 8 || new TextEncoder().encode(pwd.next).length > 72) {
      notify("Password requirement: use at least 8 characters and no more than 72 UTF-8 bytes. Please choose a longer password.", "error");
      return;
    }
    if (!pwd.next || pwd.next !== pwd.confirm) {
      notify("Passwords do not match yet. Please type the same password in both fields.", "error");
      return;
    }
    if (!confirmAction || confirmAction.type !== "save-password") {
      requestSavePassword();
      return;
    }
  }

  async function savePasswordConfirmed() {
    setPwdSaving(true);
    try {
      const res = await axios.put(`${API}/api/users/${user.id}/password`, {
        current: pwd.current,
        next: pwd.next,
      });
      notify(res.data?.message || "Password changed.", "success");
      setPwd({ current: "", next: "", confirm: "" });
      setPasswordEditing(false);
      const updated = await loadUser(user.id);
      if (updated.profileCompleted && isProfileIncomplete) {
        setTimeout(() => {
          if (updated.role === "teacher") navigate("/TeacherDashboard");
          else if (updated.role === "admin") navigate("/AdminDashboard");
          else navigate("/StudentDashboard");
        }, 400);
      }
    } catch (err) {
      if (err?.response?.data?.code === "INCORRECT_PASSWORD") setPwd(current => ({ ...current, current: "" }));
      notify(err?.response?.data?.message || "Could not change password. Check current password.", "error");
    } finally {
      setPwdSaving(false);
    }
  }

  /**
   * The two account dialogs share their fields with the old inline forms.
   *
   * !! They are functions, not components, so they read the same form state
   * !! and the same save handlers as the rest of the page. Splitting the state
   * !! out would mean two copies of the validation, and the password rule
   * !! already lives in one place on purpose.
   */
  function renderDetailsForm() {
    const isStudent = user?.role === "student";
    const formClass = isStudent ? kid.kidForm : styles.proForm;
    const rowClass = isStudent ? kid.kidRow : styles.proRow;
    const fieldClass = isStudent ? kid.kidField : styles.proField;
    const labelClass = isStudent ? kid.kidFieldLabel : styles.proLabel;
    const inputClass = isStudent ? kid.kidInput : styles.proInput;
    const noteClass = isStudent ? kid.kidFieldNote : styles.proFieldNote;
    const primaryClass = isStudent ? kid.kidPrimaryBtn : styles.proBtn;
    const ghostClass = isStudent ? kid.kidGhostBtn : styles.proBtnGhost;

    return (
      <form onSubmit={saveProfile} className={styles.editForm}>
        <div className={`${styles.editFormBody} ${formClass}`}>
          <div className={rowClass}>
            <label className={fieldClass}>
              <span className={labelClass}>{ACCOUNT.firstName}</span>
              <input
                className={inputClass}
                name="firstName"
                value={form.firstName}
                onChange={onChange}
                required
                maxLength={MAX_NAME_LENGTH}
                autoComplete="given-name"
                aria-invalid={Boolean(nameErrors.firstName)}
                aria-describedby={nameErrors.firstName ? "profile-firstName-error" : undefined}
              />
              {nameErrors.firstName && <span id="profile-firstName-error" className={styles.fieldError} role="alert">{nameErrors.firstName}</span>}
            </label>
            <label className={fieldClass}>
              <span className={labelClass}>{ACCOUNT.lastName} (optional)</span>
              <input
                className={inputClass}
                name="lastName"
                value={form.lastName}
                onChange={onChange}
                maxLength={MAX_NAME_LENGTH}
                autoComplete="family-name"
                aria-invalid={Boolean(nameErrors.lastName)}
                aria-describedby={nameErrors.lastName ? "profile-lastName-error" : undefined}
              />
              {nameErrors.lastName && <span id="profile-lastName-error" className={styles.fieldError} role="alert">{nameErrors.lastName}</span>}
            </label>
          </div>

          <label className={fieldClass}>
            <span className={labelClass}>{ACCOUNT.email}</span>
            <input className={inputClass} value={form.email} readOnly disabled />
            <span className={noteClass}>
              {isStudent
                ? ACCOUNT.emailLocked
                : "Your email is how you sign in and receive password resets, so it can't be changed here. An administrator can update it."}
            </span>
          </label>

          <div className={rowClass}>
            <label className={fieldClass}>
              <span className={labelClass}>{ACCOUNT.country}</span>
              <select
                className={inputClass}
                name="country"
                value={form.country}
                onChange={onChange}
              >
                <option value="">{isStudent ? "-" : "Select country"}</option>
                {COUNTRY_OPTIONS.map((country) => (
                  <option key={country} value={country}>{country}</option>
                ))}
              </select>
            </label>
            <label className={fieldClass}>
              <span className={labelClass}>{ACCOUNT.birthday}</span>
              <input
                className={inputClass}
                type="date"
                name="birthDate"
                value={form.birthDate}
                onChange={onChange}
              />
            </label>
          </div>

          {isStudent ? (
            <label className={fieldClass}>
              <span className={labelClass}>{ACCOUNT.timeZone}</span>
              <div className={styles.timezoneControl}>
                <select
                  className={inputClass}
                  name="timezone"
                  value={form.timezone}
                  onChange={onChange}
                  required
                >
                  <option value="">-</option>
                  {form.timezone && !TIMEZONE_OPTIONS.includes(form.timezone) && (
                    <option value={form.timezone}>{formatTimezoneLabel(form.timezone)}</option>
                  )}
                  {TIMEZONE_OPTIONS.map((timezone) => (
                    <option key={timezone} value={timezone}>{formatTimezoneLabel(timezone)}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className={styles.detectBtn}
                  onClick={autoDetectTimezone}
                >
                  Auto Detect
                </button>
              </div>
            </label>
          ) : (
            <label className={fieldClass}>
              <span className={labelClass}>{ACCOUNT.timeZone}</span>
              <input
                className={inputClass}
                name="timezone"
                value={form.timezone}
                onChange={onChange}
                required
              />
            </label>
          )}

          <label className={fieldClass}>
            <span className={labelClass}>
              {isStudent ? ACCOUNT.passwordLabel : "Current password"}
            </span>
            <PasswordInput
              className={inputClass}
              label="current password"
              value={detailsPassword}
              onChange={(e) => setDetailsPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
            <span className={noteClass}>
              {isStudent ? ACCOUNT.passwordToSave : "Required to save changes."}
            </span>
          </label>
        </div>

        <div className={styles.editFormActions}>
          <button type="button" className={ghostClass} onClick={cancelProfileEdit}>
            {ACCOUNT.cancel}
          </button>
          <button type="submit" className={primaryClass} disabled={saving}>
            {saving
              ? (isStudent ? ACCOUNT.savingDetails : "Saving...")
              : (isStudent ? ACCOUNT.saveDetails : "Save changes")}
          </button>
        </div>
      </form>
    );
  }

  function renderPasswordForm() {
    const isStudent = user?.role === "student";
    const formClass = isStudent ? kid.kidForm : styles.proForm;
    const rowClass = isStudent ? kid.kidRow : styles.proRow;
    const fieldClass = isStudent ? kid.kidField : styles.proField;
    const labelClass = isStudent ? kid.kidFieldLabel : styles.proLabel;
    const inputClass = isStudent ? kid.kidInput : styles.proInput;
    const noteClass = isStudent ? kid.kidFieldNote : styles.proFieldNote;
    const primaryClass = isStudent ? kid.kidPrimaryBtn : styles.proBtn;
    const ghostClass = isStudent ? kid.kidGhostBtn : styles.proBtnGhost;

    return (
      <form onSubmit={changePassword} className={styles.editForm}>
        <div className={`${styles.editFormBody} ${formClass}`}>
          <label className={fieldClass}>
            <span className={labelClass}>
              {isStudent ? ACCOUNT.currentPassword : "Current password"}
            </span>
            <PasswordInput
              className={inputClass}
              label="current password"
              value={pwd.current}
              name="currentPassword"
              onChange={(e) => setPwd((p) => ({ ...p, current: e.target.value }))}
              autoComplete="current-password"
              required
            />
          </label>

          <div className={rowClass}>
            <label className={fieldClass}>
              <span className={labelClass}>{ACCOUNT.newPassword}</span>
              <PasswordInput
                className={inputClass}
                label="new password"
                value={pwd.next}
                name="newPassword"
                onChange={(e) => setPwd((p) => ({ ...p, next: e.target.value }))}
                autoComplete="new-password"
                required
              />
            </label>
            <label className={fieldClass}>
              <span className={labelClass}>
                {isStudent ? ACCOUNT.confirmPassword : "Confirm new password"}
              </span>
              <PasswordInput
                className={inputClass}
                label="confirm new password"
                value={pwd.confirm}
                name="confirmPassword"
                onChange={(e) => setPwd((p) => ({ ...p, confirm: e.target.value }))}
                autoComplete="new-password"
                required
              />
            </label>
          </div>

          <p className={noteClass}>
            Password requirement: use at least 8 characters and make both fields match.
            A short phrase you can remember is stronger than one short word.
          </p>
        </div>

        <div className={styles.editFormActions}>
          <button type="button" className={ghostClass} onClick={cancelPasswordEdit}>
            {ACCOUNT.cancel}
          </button>
          <button type="submit" className={primaryClass} disabled={pwdSaving}>
            {pwdSaving
              ? (isStudent ? ACCOUNT.savingPassword : "Updating...")
              : (isStudent ? ACCOUNT.savePassword : "Update password")}
          </button>
        </div>
      </form>
    );
  }

  /**
   * The student's own account page.
   *
   * !! This was the admin's screen with the admin's words on it: "Profile
   * !! Information", a "Locked" badge over a form of disabled inputs, a
   * !! "Security" card, a "Contract" card, and a table of user IDs.
   * !!
   * !! So it is a different screen, not a restyled one. It answers the three
   * !! questions a student has about their own account - how many classes
   * !! are left, what am I learning, and who is my teacher - and then lets
   * !! them change their picture, their details and their password.
   * !!
   * !! The number is the picture, and it is the same counter the home page
   * !! has, so a student learns one shape and sees it everywhere.
   */
  function renderStudentAccount() {
    const classesTotal = Number(contract.total || 0);
    const classesLeft = contract.state === "cancelled" ? 0 : Number(contract.left || 0);
    const usedPct = classesTotal > 0 ? Math.min(100, Math.round((contract.used / classesTotal) * 100)) : 0;

    const teacherName = details.teacher_first_name
      ? `${details.teacher_first_name} ${details.teacher_last_name || ""}`.trim()
      : details.teacher_name;

    const planEnd =
      contract.expiry?.detail?.replace(/^Contract ends /, "") || contract.expiry?.when || "";

    const birthday = formatBirthday(form.birthDate);

    const details_rows = [
      { label: ACCOUNT.yourName, value: fullName },
      { label: ACCOUNT.birthday, value: birthday },
      { label: ACCOUNT.country, value: form.country },
      {
        label: ACCOUNT.timeZone,
        value: form.timezone ? formatTimezoneLabel(form.timezone) : "",
      },
      { label: ACCOUNT.email, value: form.email },
    ].filter((row) => row.value);

    return (
      <div className={kid.kidAccount}>
        {/* Something still to do. */}
        {isProfileIncomplete ? (
          <section className={kid.kidNotice}>
            <h2 className={kid.kidNoticeTitle}>{ACCOUNT.finishProfile}</h2>
            <p className={kid.kidNoticeBody}>{ACCOUNT.finishProfileHelp}</p>
            <ul className={kid.kidNoticeList}>
              <li className={kid.kidNoticeItem}>
                <span className={kid.kidNoticeTick} aria-hidden="true">
                  <i className={`bi ${user?.profileImageUrl ? "bi-check2" : "bi-circle"}`} />
                </span>
                {ACCOUNT.needPicture}
              </li>
            </ul>
          </section>
        ) : null}

        {/* Who this is. */}
        <section className={kid.kidAccountHero}>
          <div className={kid.kidAvatarWrap}>
            <button
              type="button"
              className={kid.kidAvatarButton}
              onClick={() => setAvatarMenuOpen((open) => !open)}
              aria-label={ACCOUNT.changePicture}
            >
              <AuthenticatedImage
                className={kid.kidAvatar}
                src={user?.profileImageUrl}
                alt={`${fullName} profile`}
                fallback={<img className={kid.kidAvatar} src={pfp} alt={`${fullName} profile`} />}
              />
              <span className={kid.kidAvatarEdit} aria-hidden="true">
                +
              </span>
            </button>
            {avatarMenuOpen && (
              <div className={styles.avatarMenu}>
                <button type="button" onClick={() => { setPreviewOpen(true); setAvatarMenuOpen(false); }}>
                  See profile picture
                </button>
                <button type="button" onClick={chooseProfilePicture} disabled={pictureUploading}>
                  Upload file
                </button>
                <button type="button" onClick={takeProfilePicture} disabled={pictureUploading}>
                  Take picture
                </button>
              </div>
            )}
          </div>

          <div className={kid.kidHeroText}>
            <h1 className={kid.kidHeroName}>{ACCOUNT.hello(form.firstName || fullName)}</h1>
            <span className={kid.kidHeroRole}>{formatRole(user.role)}</span>
            <p className={kid.kidHeroEmail}>{form.email}</p>
          </div>
        </section>

        {/* The number is the picture. */}
        {classesTotal > 0 ? (
          <section className={kid.kidPlanCard}>
            <p className={kid.sectionTitle}>{ACCOUNT.classesLeft}</p>
            <div className={kid.kidCounterRow}>
              <span className={kid.kidCounterNumber}>{classesLeft}</span>
              <span className={kid.kidCounterOf}>{ACCOUNT.of(classesTotal)}</span>
            </div>
            <div className={kid.kidCounterBar}>
              <div className={kid.kidCounterBarFill} style={{ width: `${usedPct}%` }} />
            </div>
            {planEnd ? <p className={kid.kidPlanNote}>{ACCOUNT.planEnds(planEnd)}</p> : null}
          </section>
        ) : null}

        {/* What the student is learning, and who is teaching them. */}
        <div className={kid.kidTwoUp}>
          <section className={kid.kidInfoCard}>
            <p className={kid.sectionTitle}>{ACCOUNT.yourClass}</p>
            <p className={kid.kidInfoValue}>{details.course_name || ACCOUNT.notSet}</p>
          </section>
          <section className={kid.kidInfoCard}>
            <p className={kid.sectionTitle}>{ACCOUNT.yourTeacher}</p>
            <p className={kid.kidInfoValue}>{teacherName || ACCOUNT.notSet}</p>
          </section>
        </div>

        {/* About you. Read it, then change it. */}
        <section className={kid.kidCard}>
          <div className={kid.kidCardHead}>
            <h2 className={kid.kidCardTitle}>{ACCOUNT.aboutYou}</h2>
            {!profileEditing ? (
              <button
                type="button"
                className={kid.kidGhostBtn}
                onClick={() => setProfileEditing(true)}
              >
                {ACCOUNT.changeDetails}
              </button>
            ) : null}
          </div>

          <div className={kid.kidList}>
            {details_rows.map((row) => (
              <div key={row.label} className={kid.kidListRow}>
                <span className={kid.kidListLabel}>{row.label}</span>
                <span className={kid.kidListValue}>{row.value}</span>
              </div>
            ))}
          </div>
        </section>

        {/* The password. */}
        <section className={kid.kidCard}>
          <div className={kid.kidCardHead}>
            <h2 className={kid.kidCardTitle}>{ACCOUNT.yourPassword}</h2>
            <button
              type="button"
              className={kid.kidGhostBtn}
              onClick={() => setPasswordEditing(true)}
            >
              {ACCOUNT.changePassword}
            </button>
          </div>
          <p className={kid.kidFieldNote}>
            Change it in the box that opens.
          </p>
        </section>

        {/* LINE reminders. Optional, but the fastest way to hear about a class. */}
        <LineConnectCard userId={user.id} />

        <button className={kid.kidLogout} type="button" onClick={handleLogout}>
          {ACCOUNT.menuLogOut}
        </button>
      </div>
    );
  }

  /**
   * A teacher's and an admin's account page.
   *
   * !! The same shape as the student's page - a stack of cards, one thing in
   * !! each - at an adult's proportions. One product, two sizes.
   *
   * !! The big change is that the details are READ, not edited. The old page
   * !! showed a form of disabled inputs with a "Locked" badge over it, which
   * !! is a form you cannot use and a badge that says "no". Now the facts are
   * !! a list, and "Edit details" turns the list into inputs.
   */
  function renderStaffAccount() {
    const isAdmin = user.role === "admin";

    const facts = [
      { label: "First name", value: form.firstName },
      { label: "Last name", value: form.lastName },
      { label: "Email", value: form.email },
      { label: "Country", value: form.country },
      { label: "Birthday", value: formatBirthday(form.birthDate) },
      { label: "Age", value: age === null ? "" : `${age} years old` },
      { label: "Time zone", value: form.timezone ? formatTimezoneLabel(form.timezone) : "" },
    ].filter((fact) => fact.value);

    return (
      <div className={styles.proPage}>
        {/* Who this is. */}
        <section className={styles.proHero}>
          <div className={styles.avatarWrap}>
            <button
              type="button"
              className={styles.avatarButton}
              onClick={() => setAvatarMenuOpen((open) => !open)}
              aria-label="Open profile picture options"
            >
              <AuthenticatedImage
                className={styles.avatar}
                src={user?.profileImageUrl}
                alt={`${fullName} profile`}
                fallback={<img className={styles.avatar} src={pfp} alt={`${fullName} profile`} />}
              />
              <span className={styles.avatarEditMark}>+</span>
            </button>
            {avatarMenuOpen && (
              <div className={styles.avatarMenu}>
                <button type="button" onClick={() => { setPreviewOpen(true); setAvatarMenuOpen(false); }}>
                  See profile picture
                </button>
                <button type="button" onClick={chooseProfilePicture} disabled={pictureUploading}>
                  Upload file
                </button>
                <button type="button" onClick={takeProfilePicture} disabled={pictureUploading}>
                  Take picture
                </button>
              </div>
            )}
          </div>

          <div className={styles.proHeroText}>
            <h1 className={styles.proHeroName}>{fullName}</h1>
            <div className={styles.proHeroMeta}>
              <span className={styles.proBadge}>{formatRole(user.role)}</span>
              <span className={styles.proBadge}>{formatRole(user.status)}</span>
            </div>
            <p className={styles.proHeroEmail}>{form.email}</p>
          </div>
        </section>

        {/* The work: what this person is here to do. */}
        {isAdmin ? (
          <section className={styles.proCard}>
            <div className={styles.proSectionHead}>
              <h2 className={styles.proSectionTitle}>Administration</h2>
              <span className={styles.proBadge}>Admin</span>
            </div>
            <div className={styles.proStatGrid}>
              <div className={styles.proStat}>
                <span className={styles.proStatLabel}>Active students</span>
                <span className={styles.proStatValue}>{details.active_students ?? 0}</span>
              </div>
              <div className={styles.proStat}>
                <span className={styles.proStatLabel}>Active teachers</span>
                <span className={styles.proStatValue}>{details.active_teachers ?? 0}</span>
              </div>
              <div className={styles.proStat}>
                <span className={styles.proStatLabel}>Archived users</span>
                <span className={styles.proStatValue}>{details.archived_users ?? 0}</span>
              </div>
              <div className={styles.proStat}>
                <span className={styles.proStatLabel}>Account status</span>
                <span className={styles.proStatValue}>{formatRole(user.status)}</span>
              </div>
            </div>
          </section>
        ) : (
          <section className={styles.proCard}>
            <div className={styles.proSectionHead}>
              <h2 className={styles.proSectionTitle}>Teaching profile</h2>
              <span className={styles.proBadge}>Teacher</span>
            </div>

            <div className={styles.proStatGrid}>
              <div className={styles.proStat}>
                <span className={styles.proStatLabel}>Active students</span>
                <span className={styles.proStatValue}>{details.active_students ?? 0}</span>
              </div>
              <div className={styles.proStat}>
                <span className={styles.proStatLabel}>Upcoming classes</span>
                <span className={styles.proStatValue}>{details.upcoming_classes ?? 0}</span>
              </div>
              <div className={styles.proStat}>
                <span className={styles.proStatLabel}>Experience</span>
                <span className={styles.proStatValue}>
                  {details.experience_years == null || details.experience_years === ""
                    ? "—"
                    : `${details.experience_years} ${Number(details.experience_years) === 1 ? "year" : "years"}`}
                </span>
              </div>
            </div>

            <div className={styles.proFacts}>
              <div className={styles.proFact}>
                <span className={styles.proFactLabel}>Specializations</span>
                <div className={styles.specializationList}>
                  {String(details.specialization || "").split(",").map(value => value.trim()).filter(Boolean).map(value => (
                    <span key={value} className={styles.specializationTag}>{value.charAt(0).toUpperCase() + value.slice(1)}</span>
                  ))}
                  {!String(details.specialization || "").trim() && <span className={styles.proFactValue}>—</span>}
                </div>
              </div>
              <div className={styles.proFact}>
                <span className={styles.proFactLabel}>Courses</span>
                <span className={styles.proFactValue}>{formatValue(details.courses)}</span>
              </div>
            </div>

            <label className={styles.checkboxOption} htmlFor="teacher-teaches-children">
              <input
                id="teacher-teaches-children"
                type="checkbox"
                checked={teachesChildren}
                disabled={childrenSaving}
                onChange={(e) => saveTeachesChildren(e.target.checked)}
              />
              <span>
                I will teach students of any age, including children under 13
                <p className={styles.checkboxOptionHint}>
                  {teachesChildren
                    ? "You can be recommended for any student."
                    : "You will not be recommended for students under 13. The school is told this, and your other settings are unchanged."}
                  {childrenSaving ? " Saving..." : ""}
                </p>
              </span>
            </label>
          </section>
        )}

        {/* The details. Read them, then change them. */}
        <section className={styles.proCard}>
          <div className={styles.proSectionHead}>
            <h2 className={styles.proSectionTitle}>Profile information</h2>
            {!profileEditing ? (
              <button
                type="button"
                className={styles.proBtnGhost}
                onClick={() => setProfileEditing(true)}
              >
                Edit details
              </button>
            ) : null}
          </div>

          {profileEditing ? null : (
            <div className={styles.proFacts}>
              {facts.map((fact) => (
                <div key={fact.label} className={styles.proFact}>
                  <span className={styles.proFactLabel}>{fact.label}</span>
                  <span className={styles.proFactValue}>{fact.value}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* The password. */}
        <section className={styles.proCard}>
          <div className={styles.proSectionHead}>
            <h2 className={styles.proSectionTitle}>Security</h2>
            <button
              type="button"
              className={styles.proBtnGhost}
              onClick={() => setPasswordEditing(true)}
            >
              Change password
            </button>
          </div>
          <p className={styles.proFactValue}>
            Your password is not shown to anyone, including the admin.
          </p>
        </section>

        {/* The facts about the account itself, and the way out. */}
        <section className={styles.proCard}>
          <div className={styles.proSectionHead}>
            <h2 className={styles.proSectionTitle}>Account</h2>
            <span className={styles.proBadge}>
              {user.profileCompleted ? "Complete" : "Incomplete"}
            </span>
          </div>
          <div className={styles.proFacts}>
            <div className={styles.proFact}>
              <span className={styles.proFactLabel}>User ID</span>
              <span className={styles.proFactValue}>{user.id}</span>
            </div>
            <div className={styles.proFact}>
              <span className={styles.proFactLabel}>Role</span>
              <span className={styles.proFactValue}>{formatRole(user.role)}</span>
            </div>
            <div className={styles.proFact}>
              <span className={styles.proFactLabel}>Created</span>
              <span className={styles.proFactValue}>
                {formatAccountDate(user.createdAt, user.timezone)}
              </span>
            </div>
          </div>
          <div className={styles.proActions}>
            <button className={styles.proLogout} type="button" onClick={handleLogout}>
              Log out
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!user) {
    return (
      <main className={styles.pageShell}>
        <section className={styles.emptyState}>
          <h1>Account</h1>
          <p>You are not logged in.</p>
        </section>
      </main>
    );
  }


  return (
    <main className={styles.pageShell}>
      {isStudent && lineCheckError && <section className={styles.notice} role="alert">
        <p>{lineCheckError} Your account details are still available.</p>
        <button type="button" onClick={() => setLineCheckAttempt(attempt => attempt + 1)}>Retry LINE check</button>
      </section>}
      {pictureError && <p className={styles.fieldError} role="alert">{pictureError}</p>}
      <div className={styles.accountPage}>
        {user.studentSetupStatus === 1 ? (
          renderStudentInitialSetup()
        ) : firstSetupActive ? (
          renderFirstProfileSetup()
        ) : user.role === "student" ? (
          renderStudentAccount()
        ) : (
          <>
            {isProfileIncomplete && (
              <section className={styles.notice}>
                <div>
                  <strong>Complete your profile</strong>
                  <span>Upload a profile picture to access your dashboard.</span>
                </div>
                <ul className={styles.requirementList}>
                  {completionItems.map((item) => (
                    <li key={item.label} className={item.complete ? styles.completeItem : styles.incompleteItem}>
                      {item.label}
                    </li>
                  ))}
                </ul>
              </section>
            )}

          {renderStaffAccount()}
          </>
        )}
      </div>

      <input
        ref={fileInputRef}
        className={styles.firstSetupFileInput}
        type="file"
        accept={PROFILE_PICTURE_ACCEPT}
        aria-label="Choose a profile picture"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) handleProfileFile(file);
          event.target.value = "";
        }}
      />

      {cropModal && (
        <ModalPortal>
          <div className={styles.modalBackdrop} onPointerMove={moveCropDrag} onPointerUp={endCropDrag} onPointerLeave={endCropDrag}>
          <section className={styles.cropModal}>
            <div className={styles.modalHeader}>
              <h2>Adjust profile picture</h2>
              <button type="button" className={styles.closeBtn} onClick={closeCropModal}>x</button>
            </div>
            <div className={styles.cropStage}>
              <div
                className={styles.cropFrame}
                onPointerDown={startCropDrag}
                role="presentation"
              >
                <img
                  ref={cropImageRef}
                  src={cropModal.src}
                  alt="Crop preview"
                  onError={() => {
                    closeCropModal();
                    const message = "This picture could not be opened. It may be damaged. Choose another JPG, PNG, WebP, or GIF image.";
                    setPictureError(message);
                    notify(message, "error");
                  }}
                  draggable="false"
                  onLoad={(e) => setCropImageSize({
                    width: e.currentTarget.naturalWidth,
                    height: e.currentTarget.naturalHeight,
                  })}
                  style={cropPreviewStyle}
                />
                <div className={styles.cropMask} />
              </div>
              <p>Drag to reposition. Use zoom to fit the face inside the circle.</p>
              <div className={styles.zoomControl}>
                <span>-</span>
                <input
                  type="range"
                  min="1"
                  max="3"
                  step="0.01"
                  value={crop.zoom}
                  onChange={(e) => {
                    const nextZoom = Number(e.target.value);
                    setCrop((current) => clampCropPosition({ ...current, zoom: nextZoom }));
                  }}
                />
                <span>+</span>
              </div>
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.textBtn} onClick={closeCropModal}>Cancel</button>
              <button type="button" className={styles.primaryBtn} onClick={requestSavePicture} disabled={pictureUploading}>
                {pictureUploading ? "Saving..." : "Save Picture"}
              </button>
            </div>
          </section>
        </div>
        </ModalPortal>
      )}

      {/* Portalled so the backdrop covers the whole viewport. See ModalPortal. */}
      <ModalPortal>
        {confirmAction && (
          <div
            className={`${styles.modalBackdrop} ${styles.confirmBackdrop}`}
            onClick={closeConfirmAction}
          >
            <section className={styles.confirmModal} onClick={(e) => e.stopPropagation()}>
              <h2>{confirmAction.title}</h2>
              <p className={styles.confirmBody}>{confirmAction.message}</p>
              <div className={styles.confirmActions}>
                <button type="button" className={styles.textBtn} onClick={closeConfirmAction}>
                  Cancel
                </button>
                <button type="button" className={styles.primaryBtn} onClick={performConfirmAction}>
                  {confirmAction.confirmLabel}
                </button>
              </div>
            </section>
          </div>
        )}
        {cameraOpen && (
          <div className={styles.modalBackdrop}>
            <section className={styles.cameraModal}>
              <div className={styles.modalHeader}>
                <h2>Take profile picture</h2>
                <button type="button" className={styles.closeBtn} onClick={closeCameraModal}>x</button>
              </div>
              <div className={styles.cameraBody}>
                <div className={styles.cameraFrame}>
                  {cameraStarting && <span>Starting camera...</span>}
                  <video ref={cameraVideoRef} playsInline muted />
                </div>
              </div>
              <div className={styles.modalActions}>
                <button type="button" className={styles.textBtn} onClick={closeCameraModal}>Cancel</button>
                <button type="button" className={styles.primaryBtn} onClick={captureProfilePicture} disabled={cameraStarting}>
                  Capture
                </button>
              </div>
            </section>
          </div>
        )}

        {previewOpen && (
          <div className={styles.modalBackdrop} onClick={() => setPreviewOpen(false)}>
            <section className={styles.previewModal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h2>Profile picture</h2>
                <button type="button" className={styles.closeBtn} onClick={() => setPreviewOpen(false)}>x</button>
              </div>
              <div className={styles.previewBody}>
                <AuthenticatedImage
                  src={user?.profileImageUrl}
                  alt={`${fullName} profile preview`}
                  fallback={<img src={pfp} alt={`${fullName} profile preview`} />}
                />
              </div>
            </section>
          </div>
        )}

        {/* Change my details opens here so the card behind it stays read-only. */}
        {editDialogOpen && profileEditing && (
          <div className={styles.modalBackdrop} onClick={cancelProfileEdit}>
            <section className={styles.editModal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h2>{user?.role === "student" ? ACCOUNT.changeDetails : "Edit details"}</h2>
                <button type="button" className={styles.closeBtn} onClick={cancelProfileEdit}>x</button>
              </div>
              {renderDetailsForm()}
            </section>
          </div>
        )}

        {/* Change my password opens here so the card behind it stays read-only. */}
        {editDialogOpen && passwordEditing && (
          <div className={styles.modalBackdrop} onClick={cancelPasswordEdit}>
            <section className={styles.editModal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h2>{user?.role === "student" ? ACCOUNT.changePassword : "Change password"}</h2>
                <button type="button" className={styles.closeBtn} onClick={cancelPasswordEdit}>x</button>
              </div>
              {renderPasswordForm()}
            </section>
          </div>
        )}
      </ModalPortal>
    </main>
  );
}
