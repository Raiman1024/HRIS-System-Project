document.addEventListener('DOMContentLoaded', () => {
  const sectionButtons = Array.from(document.querySelectorAll('.accordion-header'));
  const sections = Array.from(document.querySelectorAll('.accordion-item'));
  const alertBanner = document.getElementById('alertBanner');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const confirmPasswordInput = document.getElementById('confirmPassword');
  const passwordStrength = document.getElementById('passwordStrength');
  const togglePasswordButton = document.getElementById('togglePassword');
  const submitButton = document.getElementById('submitButton');
  const previewModal = document.getElementById('previewModal');
  const previewContent = document.getElementById('previewContent');
  const closePreview = document.getElementById('closePreview');
  const employeeIdInput = document.getElementById('employeeId');
  const notificationDropdown = document.getElementById('notificationDropdown');
  const profileDropdown = document.getElementById('profileDropdown');
  const tabButtons = Array.from(document.querySelectorAll('.tab-nav .tab'));

  const updateTopbarDateTime = () => {
    const dateElement = document.getElementById('currentDate');
    const timeElement = document.getElementById('liveClock');
    if (!dateElement || !timeElement) return;
    const now = new Date();
    const options = { month: 'short', day: 'numeric', year: 'numeric' };
    dateElement.textContent = now.toLocaleDateString('en-US', options);
    timeElement.textContent = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };
  updateTopbarDateTime();
  setInterval(updateTopbarDateTime, 1000);

  const closeTopbarPanels = (except = null) => {
    if (notificationDropdown && notificationDropdown !== except) notificationDropdown.hidden = true;
    if (profileDropdown && profileDropdown !== except) profileDropdown.hidden = true;
  };

  const documentFields = [
    'nbiClearance',
    'barangayClearance',
    'policeClearance',
    'resume',
    'file201'
  ];
  // How big a document may be: 5 MB each, the 201 file 7 MB (often a scan of many pages) - and all of them together 7 MB,
  // since they are sent with the one save, which carries at most 10 MB (server.js; 2026-11-19, with the 201 file)
  const MB = 1024 * 1024, ALL_FILES_MAX = 7 * MB;
  const fileMax = (key) => (key === 'file201' ? 7 : 5) * MB;

  const state = {
    personal: {
      firstName: '',
      middleName: '',
      lastName: '',
      suffix: '',
      age: '',
      birthDate: '',
      gender: 'Male',
      civilStatus: '',
      mobileNumber: '',
      emailAddress: '',
      addressField: '',
      emergencyContactName: '',
      emergencyRelationship: '',
      emergencyContactNumber: ''
    },
    account: {
      employeeId: '',
      username: '',
      password: '',
      confirmPassword: '',
      position: 'Admin Assistant',
      roleField: 'Employee',
      dateHired: '',
      employmentStatus: 'Active'
    },
    benefits: {
      tinNumber: '',
      sssNumber: '',
      philhealthNumber: '',
      pagibigNumber: ''
    },
    documents: {
      nbiClearance: null,
      barangayClearance: null,
      policeClearance: null,
      resume: null,
      file201: null
    }
  };

  const reservedUsernames = ['admin', 'employee', 'hr', 'test', 'user'];

  const getInputValue = (id) => document.getElementById(id)?.value.trim() || '';

  const setAlert = (message, type = 'success') => {
    if (!alertBanner) return;
    alertBanner.textContent = message;
    alertBanner.style.display = 'flex';
    alertBanner.dataset.tone = type === 'error' ? 'error' : 'success';
    alertBanner.setAttribute('role', type === 'error' ? 'alert' : 'status');
    alertBanner.hidden = false;
    window.setTimeout(() => {
      alertBanner.hidden = true;
    }, 5500);
  };

  const clearAllInvalid = () => {
    document.querySelectorAll('.invalid').forEach((element) => {
      element.classList.remove('invalid');
      element.removeAttribute('data-error');
    });
  };

  const resetRegistration = () => {
    clearAllInvalid();

    state.personal = {
      firstName: '',
      middleName: '',
      lastName: '',
      suffix: '',
      age: '',
      birthDate: '',
      gender: 'Male',
      civilStatus: '',
      mobileNumber: '',
      emailAddress: '',
      addressField: '',
      emergencyContactName: '',
      emergencyRelationship: '',
      emergencyContactNumber: ''
    };

    state.account = {
      employeeId: '',
      username: '',
      password: '',
      confirmPassword: '',
      position: 'Admin Assistant',
      roleField: 'Employee',
      dateHired: '',
      employmentStatus: 'Active'
    };

    state.benefits = {
      tinNumber: '',
      sssNumber: '',
      philhealthNumber: '',
      pagibigNumber: ''
    };

    state.documents = {
      nbiClearance: null,
      barangayClearance: null,
      policeClearance: null,
      resume: null,
      file201: null
    };

    const formFieldIds = [
      'firstName', 'middleName', 'lastName', 'suffix', 'age', 'birthDate',
      'mobileNumber', 'emailAddress', 'addressField', 'emergencyContactName',
      'emergencyRelationship', 'emergencyContactNumber', 'username', 'password',
      'confirmPassword', 'dateHired', 'tinNumber', 'sssNumber', 'philhealthNumber',
      'pagibigNumber'
    ];

    formFieldIds.forEach((id) => {
      setFieldValue(id, '');
    });

    document.getElementById('civilStatus').value = '';
    document.getElementById('position').value = 'Admin Assistant';
    document.getElementById('roleField').value = 'Employee';
    showRoleNeeds();
    document.querySelectorAll('input[name="gender"]').forEach((radio) => {
      radio.checked = radio.value === 'Male';
    });

    documentFields.forEach((key) => {
      const input = document.querySelector(`input[data-doc-input="${key}"]`);
      const zone = document.querySelector(`.upload-zone[data-doc-zone="${key}"]`);
      const actions = document.querySelector(`.document-card[data-document="${key}"] .document-actions`);
      const label = document.getElementById(`label-${key}`);
      if (input) input.value = '';
      if (zone) zone.hidden = false;
      if (actions) actions.hidden = true;
      if (label) label.textContent = '';
    });

    buildEmployeeId();
    updatePasswordStrengthLabel();
    setActiveSection('personal');
    localStorage.removeItem('employeeRegistrationDraft');
  };

  const saveDraft = () => {
    const draft = {
      ...state,
      activeSection: localStorage.getItem('employeeRegistrationActiveSection') || 'personal'
    };
    localStorage.setItem('employeeRegistrationDraft', JSON.stringify(draft));
    setAlert('Draft saved successfully.', 'success');
  };

  const loadDraft = () => {
    const draftJson = localStorage.getItem('employeeRegistrationDraft');
    if (!draftJson) return;
    try {
      const draft = JSON.parse(draftJson);
      Object.assign(state, draft);
      if (draft.activeSection) {
        setActiveSection(draft.activeSection);
      }
    } catch {
      localStorage.removeItem('employeeRegistrationDraft');
    }
  };

  const setFieldValue = (id, value) => {
    const element = document.getElementById(id);
    if (element) {
      element.value = value;
    }
  };

  const wizardSteps = ['personal', 'documents', 'account', 'review'];
  // An administrator account skips Documents (owner, 2026-11-03: "admin skips the documents and jumps on account setup"
  // - the admin has no attendance or payroll): Personal details, Account setup, Review
  const stepsNow = () => (isAdminAccount() ? wizardSteps.filter((step) => step !== 'documents') : wizardSteps);
  let activeStep = 'personal';
  let wizardStepShown = false;
  // the wizard's main button ("account" for an administrator, owner 2026-10-27; isAdminAccount below)
  const nextLabel = (step) => ({ personal: isAdminAccount() ? 'Continue to account →' : 'Continue to documents →', documents: 'Continue to account →', account: isAdminAccount() ? 'Review account →' : 'Review employee →', review: isAdminAccount() ? 'Create account' : 'Create employee' })[step];
  const setActiveSection = (sectionId) => showWizardStep(sectionId === 'benefits' ? 'documents' : (sectionId || 'personal'));
  const setActiveTab = (tabName) => showWizardStep(tabName === 'account' ? 'account' : 'personal');

  const renderRegistrationReview = () => {
    const review = document.getElementById('registrationReview');
    review.replaceChildren();
    // (an administrator: no government identification and no attachments - its Documents step is skipped)
    const admin = isAdminAccount();
    [['personal', 'Personal details'], ...(admin ? [] : [['benefits', 'Government identification']]), ['account', 'Account setup']].forEach(([key, title]) => {
      const group = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = title;
      const edit = document.createElement('button');
      edit.type = 'button'; edit.className = 'wizard-edit'; edit.textContent = 'Edit';
      edit.setAttribute('aria-label', 'Edit ' + title);
      edit.onclick = () => showWizardStep(key === 'benefits' ? 'documents' : key);
      heading.append(edit); group.append(heading);
      const list = document.createElement('dl');
      document.querySelectorAll('[data-section="' + key + '"] input, [data-section="' + key + '"] select, [data-section="' + key + '"] textarea').forEach(input => {
        if (['password', 'confirmPassword'].includes(input.id) || (input.type === 'radio' && !input.checked) || input.closest('.form-field')?.style.display === 'none') return;
        const row = document.createElement('div'), term = document.createElement('dt'), value = document.createElement('dd');
        term.textContent = input.type === 'radio' ? 'Gender' : (input.closest('.form-field')?.querySelector('span')?.textContent.replace(/\*/g, '').trim() || input.id);
        value.textContent = input.value || 'Not provided'; row.append(term, value); list.append(row);
      });
      group.append(list); review.append(group);
    });
    if (admin) return;
    const heading = document.createElement('h3'); heading.textContent = 'Attachments'; review.append(heading);
    documentFields.forEach(key => {
      const line = document.createElement('p');
      // The card's own title ("NBI Clearance"), without its leading emoji (digits kept: "201 File")
      const name = document.querySelector(`.document-card[data-document="${key}"] .document-card-title p`)?.textContent.replace(/^[^A-Za-z0-9]+/, '').trim();
      line.textContent = (name || key.replace(/([A-Z])/g, ' $1')) + ': ' + (state.documents[key]?.name || 'Not attached (optional)');
      if (state.documents[key]) line.className = 'is-attached';
      review.append(line);
    });
  };

  // The step bar (only this account's steps, numbered in order), the count and the buttons; again when the role changes
  const paintSteps = () => {
    const steps = stepsNow();
    document.querySelectorAll('[data-wizard-step]').forEach(button => {
      const at = steps.indexOf(button.dataset.wizardStep);
      button.hidden = at < 0;
      if (button.firstElementChild) button.firstElementChild.textContent = at + 1;
      if (button.dataset.wizardStep === activeStep) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    document.getElementById('wizardBack').hidden = activeStep === 'personal';
    document.getElementById('wizardNext').textContent = nextLabel(activeStep);
    document.getElementById('wizardStepCount').textContent = 'Step ' + (steps.indexOf(activeStep) + 1) + ' of ' + steps.length + ' · * Required fields';
  };

  const showWizardStep = (step) => {
    if (alertBanner) alertBanner.hidden = true;
    const previousStep = activeStep, steps = stepsNow();
    // (an administrator sent to Documents - a draft, an old link - goes on to Account setup)
    activeStep = steps.includes(step) ? step : step === 'documents' ? 'account' : 'personal';
    sections.forEach(section => {
      const visible = section.dataset.section === activeStep || (activeStep === 'documents' && section.dataset.section === 'benefits');
      section.hidden = !visible;
      section.style.display = visible ? 'block' : 'none';
      const panel = section.querySelector('.accordion-panel');
      if (panel) panel.style.display = 'block';
    });
    document.getElementById('registrationReview').hidden = activeStep !== 'review';
    // In the admin's window the form scrolls on its own, so each step starts at the top
    const accordion = document.getElementById('registrationAccordion');
    accordion.scrollTop = 0;
    // The new step slides in from the side it comes from: forward from the right, Back from the left (styled on the web)
    const from = steps.indexOf(previousStep), to = steps.indexOf(activeStep);
    if (wizardStepShown && from !== to) {
      accordion.dataset.stepDir = to > from ? 'forward' : 'back';
      accordion.querySelectorAll('.wizard-step-in').forEach(el => el.classList.remove('wizard-step-in'));
      void accordion.offsetWidth;
      [...sections, document.getElementById('registrationReview')].filter(el => !el.hidden).forEach(el => el.classList.add('wizard-step-in'));
    }
    wizardStepShown = true;
    paintSteps();
    localStorage.setItem('employeeRegistrationActiveSection', activeStep);
    if (activeStep === 'review') renderRegistrationReview();
  };

  const validateWizardStep = (step) => {
    const key = step === 'documents' ? 'benefits' : step;
    const errors = validateSection(key);
    if (errors.length) {
      showWizardStep(step); setAlert('Please complete the highlighted fields.', 'error'); autoScrollToErrors(errors);
    }
    return errors.length === 0;
  };

  const setupWizard = () => {
    document.body.classList.add('registration-redesign');
    const accordion = document.getElementById('registrationAccordion');
    const shell = document.createElement('div'); shell.className = 'registration-workspace';
    accordion.before(shell);
    const nav = document.createElement('nav'); nav.className = 'registration-steps'; nav.setAttribute('aria-label','Employee registration steps');
    const labels = ['Personal details', 'Documents', 'Account setup', 'Review'];
    const descriptions = ['Identity & contact', 'IDs & attachments', 'Login & employment', 'Check and create'];
    wizardSteps.forEach((step, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.wizardStep = step;
      const number = document.createElement('span'); number.textContent = index + 1;
      const text = document.createElement('span'); text.className = 'registration-step-copy';
      const label = document.createElement('strong'); label.textContent = labels[index];
      const description = document.createElement('small'); description.textContent = descriptions[index];
      text.append(label, description);
      button.append(number, text);
      button.onclick = () => {
        const steps = stepsNow(), destination = steps.indexOf(step);
        for (let i = 0; i < destination; i++) if (!validateWizardStep(steps[i])) return;
        showWizardStep(step);
      };
      nav.append(button);
    });
    shell.append(nav, accordion);
    const nameGrid = document.getElementById('firstName').closest('.form-grid');
    nameGrid.insertBefore(document.getElementById('lastName').closest('.form-field'), document.getElementById('middleName').closest('.form-field'));
    const birthField = document.getElementById('birthDate').closest('.form-field');
    birthField.parentNode.insertBefore(birthField, document.getElementById('age').closest('.form-field'));
    [['mobileNumber', 'Contact details'], ['emergencyContactName', 'Emergency contact']].forEach(([id, title]) => {
      const heading = document.createElement('h3'); heading.className = 'wizard-group-title'; heading.textContent = title; heading.dataset.groupOf = id;
      document.getElementById(id).closest('.form-grid').before(heading);
    });
    const review = document.createElement('div'); review.id = 'registrationReview'; review.hidden = true; accordion.append(review);
    const footer = document.createElement('div'); footer.className = 'wizard-footer';
    footer.innerHTML = '<span id="wizardStepCount"></span><div><a class="btn btn-secondary" href="/admin-employees.html">Cancel</a><button type="button" class="btn btn-secondary" id="wizardBack">Back</button><button type="button" class="btn btn-primary" id="wizardNext">Continue</button></div>';
    accordion.append(footer);
    document.getElementById('wizardBack').onclick = () => { const steps = stepsNow(); showWizardStep(steps[Math.max(0, steps.indexOf(activeStep)-1)]); };
    document.getElementById('wizardNext').onclick = () => {
      if (activeStep === 'review') { handleSubmit(); return; }
      const steps = stepsNow();
      if (validateWizardStep(activeStep)) showWizardStep(steps[steps.indexOf(activeStep)+1]);
    };
    const birth = document.getElementById('birthDate'), age = document.getElementById('age');
    age.readOnly = true; age.placeholder = 'Calculated from birth date';
    age.closest('.form-field').querySelector('span').textContent = 'Age · Calculated automatically';
    const today = new Date();
    birth.max = [today.getFullYear(), String(today.getMonth()+1).padStart(2,'0'), String(today.getDate()).padStart(2,'0')].join('-');
    birth.addEventListener('input', () => {
      const date = new Date(birth.value + 'T00:00:00');
      let years = today.getFullYear()-date.getFullYear();
      if (today.getMonth()<date.getMonth() || (today.getMonth()===date.getMonth() && today.getDate()<date.getDate())) years--;
      age.value = Number.isFinite(years) && date <= today ? years : '';
      state.personal.age = age.value;
    });
  };

  const updateProgress = (activeSectionId) => {
    const progressItems = Array.from(document.querySelectorAll('.progress-step'));
    progressItems.forEach((item, index) => {
      const completed = activeSectionId ? index <= getStepIndex(activeSectionId) : false;
      item.classList.toggle('completed', completed);
      item.querySelector('.progress-icon').textContent = completed ? '✓' : '○';
    });
  };

  const getStepIndex = (sectionId) => {
    switch (sectionId) {
      case 'personal': return 0;
      case 'account': return 1;
      case 'benefits': return 2;
      case 'documents': return 2;
      default: return 0;
    }
  };

  const validateEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const validatePhone = (value) => {
    let digits = value.replace(/[^\d]/g, '');
    if (digits.startsWith('63')) digits = `0${digits.slice(2)}`;
    if (digits.startsWith('9')) digits = `0${digits}`;
    return /^09\d{9}$/.test(digits);
  };

  const getPasswordStrength = (value) => {
    let score = 0;
    if (value.length >= 8) score += 1;
    if (/[A-Z]/.test(value)) score += 1;
    if (/[a-z]/.test(value)) score += 1;
    if (/\d/.test(value)) score += 1;
    if (/[^A-Za-z0-9]/.test(value)) score += 1;
    return score;
  };

  const formatStrength = (score) => {
    switch (score) {
      case 0: return { label: 'Enter a password to see strength', color: '#6b7280' };
      case 1: return { label: 'Very weak', color: '#dc2626' };
      case 2: return { label: 'Weak', color: '#f59e0b' };
      case 3: return { label: 'Fair', color: '#fbbf24' };
      case 4: return { label: 'Strong', color: '#10b981' };
      case 5: return { label: 'Very strong', color: '#0f766e' };
      default: return { label: 'Enter a password to see strength', color: '#6b7280' };
    }
  };

  const updatePasswordStrengthLabel = () => {
    const score = getPasswordStrength(passwordInput.value);
    const { label, color } = formatStrength(score);
    const labelEl = document.getElementById('passwordStrengthLabel');
    if (labelEl) {
      labelEl.textContent = label;
      labelEl.style.color = color;
    }
    const bar = document.getElementById('passwordStrengthBar');
    if (bar) {
      Array.from(bar.children).forEach((segment, index) => {
        segment.style.background = index < score ? color : '#e2e8f0';
      });
    }
  };

  const updatePasswordStrengthVisibility = () => {
    const shouldShow = document.activeElement === passwordInput
      || document.activeElement === confirmPasswordInput
      || passwordInput.value.length > 0
      || confirmPasswordInput.value.length > 0;
    passwordStrength.hidden = !shouldShow;
  };

  const markInvalid = (element, message) => {
    element.classList.add('invalid');
    element.setAttribute('data-error', message);
    const anchor = element.closest('.field-icon-wrap, .input-with-icon, .input-with-action') || element;
    let hint = anchor.nextElementSibling;
    if (!hint || !hint.classList.contains('field-error')) {
      hint = document.createElement('small');
      hint.className = 'field-error';
      anchor.insertAdjacentElement('afterend', hint);
    }
    hint.textContent = message;
  };

  const clearInvalid = (element) => {
    element.classList.remove('invalid');
    element.removeAttribute('data-error');
    const anchor = element.closest('.field-icon-wrap, .input-with-icon, .input-with-action') || element;
    const hint = anchor.nextElementSibling;
    if (hint && hint.classList.contains('field-error')) {
      hint.remove();
    }
  };

  // An administrator account (Role, the first box) needs only the name, email and username (owner, 2026-10-27: the admin
  // has no attendance); the other boxes marked * are then optional and lose their *. A number given is still checked.
  const ADMIN_OPTIONAL = ['age', 'birthDate', 'civilStatus', 'mobileNumber', 'addressField', 'emergencyContactName', 'emergencyRelationship', 'emergencyContactNumber', 'tinNumber', 'sssNumber'];
  // (a Developer is an administrator account too - it only views, and pay and government numbers show as *********:
  // developer.js on the server, owner 2026-11-09; since 2026-11-12 it sees the rest as it is)
  const isAdminAccount = () => ['Administrator', 'Developer'].includes(document.getElementById('roleField')?.value);
  // (what an administrator or developer account does not show at all - showRoleNeeds; nothing of it is saved for one)
  const ADMIN_HIDDEN = ['birthDate', 'age', 'gender', 'civilStatus', 'mobileNumber', 'addressField', 'emergencyContactName', 'emergencyRelationship', 'emergencyContactNumber', 'dateHired'];
  const isDeveloperAccount = () => document.getElementById('roleField')?.value === 'Developer';
  const showRoleNeeds = () => {
    const admin = isAdminAccount();
    ADMIN_OPTIONAL.forEach((id) => {
      const input = document.getElementById(id);
      if (!input) return;
      const mark = input.closest('.form-field')?.querySelector('.required-mark');
      if (mark) mark.hidden = admin;
      if (admin) clearInvalid(input);
    });
    // (no line under Role for an administrator or developer - owner, 2026-11-20: "removed this"; until then it said what
    // such an account needs and what a developer can see)
    const help = document.getElementById('roleHelp');
    if (help) help.hidden = true;
    // (no Position for an administrator: none of its choices fits, and the pages call an admin "Administrator")
    const position = document.getElementById('position')?.closest('.form-field');
    if (position) position.style.display = admin ? 'none' : '';
    // An administrator or developer account shows only the name boxes, the email and (step 2) the ID and the username
    // (owner, 2026-11-20: "removed other details unnecessary for the admin sign up also on the developer as well"; chose
    // "Name, email, username only" - until then the boxes stayed, only without their *). Back to Employee, all show again.
    ADMIN_HIDDEN.forEach((id) => {
      const box = (id === 'gender' ? document.querySelector('input[name="gender"]') : document.getElementById(id))?.closest('.form-field');
      if (box) box.style.display = admin ? 'none' : '';
    });
    // (a row left with nothing in it goes too; the email alone takes the whole row; the two group titles go)
    document.querySelectorAll('[data-section="personal"] .form-grid, [data-section="account"] .form-grid').forEach((grid) => {
      const fields = [...grid.children].filter((el) => el.classList.contains('form-field'));
      if (!fields.length) return;
      const showing = fields.filter((el) => el.style.display !== 'none');
      grid.style.display = showing.length ? '' : 'none';
      grid.style.gridTemplateColumns = admin && showing.length === 1 && fields.length > 1 ? 'minmax(0, 1fr)' : '';
    });
    document.querySelectorAll('.wizard-group-title[data-group-of]').forEach((heading) => { heading.style.display = admin ? 'none' : ''; });
    // (the page's words say "account" for an administrator - owner, 2026-10-27: "better if just create account or review
    // account"; an Employee keeps the employee words: the page keeps each text's own words beside its admin ones)
    document.querySelectorAll('[data-admin-text]').forEach((el) => {
      if (el.dataset.employeeText === undefined) el.dataset.employeeText = el.textContent;
      el.textContent = admin ? el.dataset.adminText : el.dataset.employeeText;
    });
    if (document.getElementById('wizardNext')) paintSteps();
  };

  const validateSection = (sectionId) => {
    const errors = [];

    if (sectionId === 'personal') {
      const required = [
        { id: 'firstName', label: 'First Name' },
        { id: 'lastName', label: 'Last Name' },
        { id: 'age', label: 'Age' },
        { id: 'birthDate', label: 'Birth Date' },
        { id: 'civilStatus', label: 'Civil Status' },
        { id: 'mobileNumber', label: 'Mobile Number' },
        { id: 'emailAddress', label: 'Email Address' },
        { id: 'addressField', label: 'Complete Address' },
        { id: 'emergencyContactName', label: 'Emergency Contact Name' },
        { id: 'emergencyRelationship', label: 'Relationship' },
        { id: 'emergencyContactNumber', label: 'Emergency Contact Number' }
      ].filter((field) => !isAdminAccount() || !ADMIN_OPTIONAL.includes(field.id));
      required.forEach((field) => {
        const input = document.getElementById(field.id);
        clearInvalid(input);
        if (!input.value.trim()) {
          markInvalid(input, `${field.label} is required`);
          errors.push({ input, message: `${field.label} is required` });
        }
      });

      const emailValue = getInputValue('emailAddress');
      if (emailValue && !validateEmail(emailValue)) {
        const input = document.getElementById('emailAddress');
        markInvalid(input, 'Enter a valid email address');
        errors.push({ input, message: 'Enter a valid email address' });
      }

      const phoneValue = getInputValue('mobileNumber');
      if (phoneValue && !validatePhone(phoneValue)) {
        const input = document.getElementById('mobileNumber');
        markInvalid(input, 'Enter a valid Philippines mobile number');
        errors.push({ input, message: 'Enter a valid Philippines mobile number' });
      }

      const ageValue = Number(getInputValue('age'));
      if (getInputValue('birthDate') && Number.isFinite(ageValue)) {
        if (ageValue < 18) {
          const input = document.getElementById('birthDate');
          markInvalid(input, 'Employee must be at least 18 years old');
          errors.push({ input, message: 'Employee must be at least 18 years old' });
        } else if (ageValue > 100) {
          const input = document.getElementById('birthDate');
          markInvalid(input, 'Enter a valid birth date');
          errors.push({ input, message: 'Enter a valid birth date' });
        }
      }
    }

    if (sectionId === 'account') {
      // (no password to check: the server makes a one-time password when the account is saved - 2026-10-20)
      const usernameValue = getInputValue('username');
      const usernameEl = document.getElementById('username');
      clearInvalid(usernameEl);
      if (!usernameValue) {
        markInvalid(usernameEl, 'Username is required');
        errors.push({ input: usernameEl, message: 'Username is required' });
      }
      if (reservedUsernames.includes(usernameValue.toLowerCase())) {
        markInvalid(usernameEl, 'Username is unavailable');
        errors.push({ input: usernameEl, message: 'Username is unavailable' });
      }
    }

    if (sectionId === 'benefits') {
      const tinInput = document.getElementById('tinNumber');
      const sssInput = document.getElementById('sssNumber');
      clearInvalid(tinInput);
      clearInvalid(sssInput);

      const tinValue = getInputValue('tinNumber');
      const sssValue = getInputValue('sssNumber');

      // TIN and SSS may be left out too (owner, 2026-11-13: "sometimes employee don't have a tin number or sss number
      // yet"; chose "Optional, checked if typed"), but a number that is given must be whole
      if (tinValue && !/^\d{3}-\d{3}-\d{3}-\d{3}$/.test(tinValue)) {
        markInvalid(tinInput, 'Format: 000-000-000-000');
        errors.push({ input: tinInput, message: 'Invalid TIN format' });
      }

      if (sssValue && !/^\d{2}-\d{7}-\d$/.test(sssValue)) {
        markInvalid(sssInput, 'Format: 00-0000000-0');
        errors.push({ input: sssInput, message: 'Invalid SSS format' });
      }

      // PhilHealth and Pag-IBIG may be left out, but a number that is given must be whole
      const philhealthInput = document.getElementById('philhealthNumber');
      const pagibigInput = document.getElementById('pagibigNumber');
      clearInvalid(philhealthInput);
      clearInvalid(pagibigInput);

      const philhealthValue = getInputValue('philhealthNumber');
      const pagibigValue = getInputValue('pagibigNumber');

      if (philhealthValue && !/^\d{2}-\d{9}-\d$/.test(philhealthValue)) {
        markInvalid(philhealthInput, 'Format: 00-000000000-0');
        errors.push({ input: philhealthInput, message: 'Invalid PhilHealth format' });
      }

      if (pagibigValue && !/^\d{4}-\d{4}-\d{4}$/.test(pagibigValue)) {
        markInvalid(pagibigInput, 'Format: 0000-0000-0000');
        errors.push({ input: pagibigInput, message: 'Invalid Pag-IBIG format' });
      }
    }

    return errors;
  };

  const autoScrollToErrors = (errors) => {
    if (!errors.length) return;
    const element = errors[0].input;
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    element.focus();
  };

  const buildEmployeeId = () => {
    const today = new Date();
    const year = today.getFullYear();
    const storedSequence = Number(localStorage.getItem('employeeRegistrationSequence') || '0') + 1;
    localStorage.setItem('employeeRegistrationSequence', storedSequence.toString());
    const padded = storedSequence.toString().padStart(4, '0');
    const id = `EMP-${year}-${padded}`;
    employeeIdInput.value = id;
    state.account.employeeId = id;
  };

  const toggleSection = (sectionId) => {
    const current = sections.find((section) => section.dataset.section === sectionId);
    if (!current) return;
    const isOpen = current.getAttribute('aria-expanded') === 'true';
    if (isOpen) {
      setActiveSection(null);
      return;
    }
    setActiveSection(sectionId);
  };

  const updateUsernameAvailability = async () => {
    const statusIcon = document.getElementById('usernameStatus');
    const value = getInputValue('username');
    if (!value) {
      statusIcon.innerHTML = '<i class="bi bi-question-circle"></i>';
      statusIcon.title = 'Enter username to check availability';
      return;
    }
    statusIcon.innerHTML = '<i class="bi bi-hourglass-split"></i>';
    statusIcon.title = 'Checking availability';
    await new Promise((resolve) => setTimeout(resolve, 600));
    const available = !reservedUsernames.includes(value.toLowerCase()) && value.length >= 4;
    statusIcon.innerHTML = available ? '<i class="bi bi-check-circle-fill"></i>' : '<i class="bi bi-x-circle-fill"></i>';
    statusIcon.style.color = available ? '#16a34a' : '#dc2626';
    statusIcon.title = available ? 'Username is available' : 'Username is unavailable';
  };

  const attachDocumentListeners = () => {
    documentFields.forEach((key) => {
      const zone = document.querySelector(`.upload-zone[data-doc-zone="${key}"]`);
      const input = document.querySelector(`input[data-doc-input="${key}"]`);
      const actions = document.querySelector(`.document-card[data-document="${key}"] .document-actions`);
      const label = document.getElementById(`label-${key}`);
      const thumb = document.getElementById(`thumb-${key}`);
      const fileIcon = document.getElementById(`fileicon-${key}`);
      const previewButton = document.querySelector(`button[data-preview="${key}"]`);
      const replaceButton = document.querySelector(`button[data-replace="${key}"]`);
      const removeButton = document.querySelector(`button[data-remove="${key}"]`);

      const updateCard = () => {
        const file = state.documents[key];
        if (file) {
          label.textContent = file.name;
          actions.hidden = false;
          zone.hidden = true;
          if (file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = () => {
              thumb.src = reader.result;
              thumb.hidden = false;
              fileIcon.hidden = true;
            };
            reader.readAsDataURL(file);
          } else {
            thumb.hidden = true;
            thumb.removeAttribute('src');
            fileIcon.hidden = false;
          }
        } else {
          label.textContent = '';
          actions.hidden = true;
          zone.hidden = false;
          thumb.hidden = true;
          thumb.removeAttribute('src');
          fileIcon.hidden = true;
        }
      };

      const fileSelected = (file) => {
        const allowed = ['application/pdf', 'image/png', 'image/jpeg'];
        if (!file || !allowed.includes(file.type) || file.size > fileMax(key)) {
          setAlert(`File must be PDF, JPG, or PNG and smaller than ${fileMax(key) / MB}MB.`, 'error');
          return;
        }
        const together = documentFields.reduce((sum, other) => sum + (other !== key && state.documents[other] ? state.documents[other].size : 0), file.size);
        if (together > ALL_FILES_MAX) {
          setAlert(`All attached files together must be under 7MB - with this one they are ${(together / MB).toFixed(1)}MB. Choose a smaller file or remove another.`, 'error');
          return;
        }
        state.documents[key] = file;
        updateCard();
      };

      if (zone && input) {
        zone.addEventListener('click', () => input.click());
        input.addEventListener('change', (event) => {
          const file = event.target.files?.[0];
          fileSelected(file);
        });

        zone.addEventListener('dragover', (event) => {
          event.preventDefault();
          zone.classList.add('drag-over');
        });
        zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
        zone.addEventListener('drop', (event) => {
          event.preventDefault();
          zone.classList.remove('drag-over');
          const file = event.dataTransfer.files?.[0];
          fileSelected(file);
        });
      }

      if (previewButton) {
        previewButton.addEventListener('click', () => {
          const file = state.documents[key];
          if (!file) return;
          if (file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = () => {
              previewContent.innerHTML = `<img src="${reader.result}" alt="Preview ${file.name}" class="preview-image" />`;
              previewModal.hidden = false;
            };
            reader.readAsDataURL(file);
          } else {
            previewContent.innerHTML = `<p style="padding:16px; color:#374151;">Preview not available for this file type. File name: <strong>${file.name}</strong></p>`;
            previewModal.hidden = false;
          }
        });
      }

      if (replaceButton) {
        replaceButton.addEventListener('click', () => input.click());
      }

      if (removeButton) {
        removeButton.addEventListener('click', () => {
          state.documents[key] = null;
          input.value = '';
          updateCard();
        });
      }

      updateCard();
    });
  };

  const bindFieldUpdates = () => {
    const updateValue = (id, category, key) => {
      const element = document.getElementById(id);
      if (!element) return;
      element.addEventListener('input', () => {
        if (category && state[category]) {
          state[category][key] = element.value;
        }
      });
    };

    updateValue('firstName', 'personal', 'firstName');
    updateValue('middleName', 'personal', 'middleName');
    updateValue('lastName', 'personal', 'lastName');
    updateValue('suffix', 'personal', 'suffix');
    updateValue('age', 'personal', 'age');
    updateValue('birthDate', 'personal', 'birthDate');
    updateValue('mobileNumber', 'personal', 'mobileNumber');
    updateValue('emailAddress', 'personal', 'emailAddress');
    updateValue('addressField', 'personal', 'addressField');
    updateValue('emergencyContactName', 'personal', 'emergencyContactName');
    updateValue('emergencyRelationship', 'personal', 'emergencyRelationship');
    updateValue('emergencyContactNumber', 'personal', 'emergencyContactNumber');

    updateValue('username', 'account', 'username');
    updateValue('password', 'account', 'password');
    updateValue('confirmPassword', 'account', 'confirmPassword');
    updateValue('position', 'account', 'position');
    updateValue('roleField', 'account', 'roleField');
    updateValue('dateHired', 'account', 'dateHired');

    document.querySelectorAll('input[name="gender"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        state.personal.gender = radio.value;
      });
    });

    document.getElementById('civilStatus').addEventListener('change', (event) => {
      state.personal.civilStatus = event.target.value;
    });
  };

  const attachPhotoUpload = () => {
    return;
  };

  const fileToDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const attachIfExists = (element, event, handler) => {
    if (!element) return;
    element.addEventListener(event, handler);
  };


  attachIfExists(togglePasswordButton, 'click', () => {
    const type = passwordInput.type === 'password' ? 'text' : 'password';
    passwordInput.type = type;
    togglePasswordButton.innerHTML = type === 'password' ? '<i class="bi bi-eye"></i>' : '<i class="bi bi-eye-slash"></i>';
  });

  const toggleConfirmPasswordButton = document.getElementById('toggleConfirmPassword');
  attachIfExists(toggleConfirmPasswordButton, 'click', () => {
    const type = confirmPasswordInput.type === 'password' ? 'text' : 'password';
    confirmPasswordInput.type = type;
    toggleConfirmPasswordButton.innerHTML = type === 'password' ? '<i class="bi bi-eye"></i>' : '<i class="bi bi-eye-slash"></i>';
  });

  [passwordInput, confirmPasswordInput].forEach((input) => {
    attachIfExists(input, 'focus', updatePasswordStrengthVisibility);
    attachIfExists(input, 'blur', updatePasswordStrengthVisibility);
    attachIfExists(input, 'input', updatePasswordStrengthVisibility);
  });

  tabButtons.forEach((button) => {
    button.addEventListener('click', () => {
      setActiveTab(button.dataset.tab);
    });
  });

  attachIfExists(usernameInput, 'input', () => {
    state.account.username = usernameInput.value;
    updateUsernameAvailability();
  });

  attachIfExists(passwordInput, 'input', updatePasswordStrengthLabel);

  attachIfExists(submitButton, 'click', () => handleSubmit());
  attachIfExists(document.getElementById('accountSubmitButton'), 'click', () => handleSubmit());
  attachIfExists(document.getElementById('addEmployeeSubmitButton'), 'click', () => goToAccountStep());
  attachIfExists(document.getElementById('backToPersonalButton'), 'click', () => {
    if (alertBanner) alertBanner.hidden = true;
    setActiveTab('employee');
  });
  attachIfExists(closePreview, 'click', () => {
    previewModal.hidden = true;
  });

  const goToAccountStep = () => {
    const personalErrors = validateSection('personal');
    if (personalErrors.length) {
      setActiveTab('employee');
      setAlert('Please fix the highlighted fields in Personal Information.', 'error');
      autoScrollToErrors(personalErrors);
      return;
    }

    const benefitsErrors = isAdminAccount() ? [] : validateSection('benefits'); // (an administrator has no Documents step)
    if (benefitsErrors.length) {
      setActiveTab('employee');
      setAlert('Please fix the highlighted fields in Government & Identification Details.', 'error');
      autoScrollToErrors(benefitsErrors);
      return;
    }

    if (alertBanner) alertBanner.hidden = true;
    setActiveTab('account');
  };

  // The new account's one-time password, shown once to the admin (2026-10-20): a short word and four digits to give the
  // employee, who signs in with it once (within its days) and then chooses their own password
  const showFirstPassword = ({ name, username, code, days }, onDone) => {
    if (!document.getElementById('firstPasswordStyles')) {
      const style = document.createElement('style');
      style.id = 'firstPasswordStyles';
      style.textContent = `
        dialog.first-password-dialog { width: min(440px, calc(100vw - 32px)); max-width: none; margin: auto; padding: 0; border: 0; border-radius: 16px; background: #fff; color: #344054; box-shadow: 0 0 0 1px #10182814, 0 24px 56px -20px #1018284d; font: inherit; }
        dialog.first-password-dialog::backdrop { background: #0f172a8c; backdrop-filter: blur(2px); }
        .first-password-card { display: grid; gap: 12px; padding: 26px 24px 20px; }
        .first-password-icon { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: #ecfdf3; color: #067647; font-size: 22px; }
        .first-password-card h3 { margin: 0; color: #101828; font-size: 19px; font-weight: 700; }
        .first-password-card p, .first-password-card small { margin: 0; color: #667085; font-size: 14px; line-height: 1.5; }
        .first-password-card small { font-size: 12.5px; }
        .first-password-card dl { display: grid; gap: 8px; margin: 4px 0; }
        .first-password-card dl div { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 14px; border-radius: 10px; background: #f2f4f7; }
        .first-password-card dt { color: #667085; font-size: 13px; }
        .first-password-card dd { margin: 0; color: #101828; font-size: 16px; font-weight: 700; letter-spacing: .02em; font-family: ui-monospace, Consolas, monospace; }
        .first-password-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .first-password-actions button { height: 42px; margin: 0; border-radius: 10px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
        .first-password-actions .fp-copy { border: 1px solid #d0d5dd; background: #fff; color: #101828; }
        .first-password-actions .fp-done { border: 1px solid #4f46e5; background: #4f46e5; color: #fff; }
        html[data-theme=dark] dialog.first-password-dialog { background: #1b2333; color: #c8d2df; }
        html[data-theme=dark] .first-password-card h3, html[data-theme=dark] .first-password-card dd { color: #f2f5f9; }
        html[data-theme=dark] .first-password-card dl div { background: #141b28; }
        html[data-theme=dark] .first-password-actions .fp-copy { border-color: #3a475c; background: #1b2333; color: #f2f5f9; }`;
      document.head.append(style);
    }
    const box = document.createElement('dialog');
    box.className = 'first-password-dialog';
    box.setAttribute('aria-labelledby', 'firstPasswordTitle');
    box.innerHTML = `<div class="first-password-card"><span class="first-password-icon" aria-hidden="true"><i class="bi bi-key"></i></span><h3 id="firstPasswordTitle">Account created</h3><p>Give these to <strong></strong> yourself. The one-time password works once, within ${Number(days) || 7} days; at that first sign-in they choose their own password.</p><dl><div><dt>Username</dt><dd class="fp-user"></dd></div><div><dt>One-time password</dt><dd class="fp-code"></dd></div></dl><div class="first-password-actions"><button type="button" class="fp-copy">Copy</button><button type="button" class="fp-done">Done</button></div><small>It is shown only now. If it is lost, make a new one in Employees › Edit information.</small></div>`;
    box.querySelector('strong').textContent = name;
    box.querySelector('.fp-user').textContent = username;
    box.querySelector('.fp-code').textContent = code;
    box.addEventListener('cancel', (event) => event.preventDefault()); // (Done closes it - not Esc, so it is not lost by accident)
    box.querySelector('.fp-copy').addEventListener('click', async (event) => {
      try { await navigator.clipboard.writeText(`Username: ${username}\nOne-time password: ${code}`); event.currentTarget.textContent = 'Copied'; }
      catch { event.currentTarget.textContent = 'Copy it by hand'; }
    });
    box.querySelector('.fp-done').addEventListener('click', () => { box.close(); box.remove(); onDone(); });
    document.body.append(box);
    box.showModal();
    box.querySelector('.fp-done').focus();
  };

  const handleSubmit = async () => {
    const revealSection = (tabName, sectionId) => {
      setActiveTab(tabName);
      setActiveSection(sectionId);
    };

    const personalErrors = validateSection('personal');
    if (personalErrors.length) {
      revealSection('employee', 'personal');
      setAlert('Please fix the highlighted fields in Personal Information.', 'error');
      autoScrollToErrors(personalErrors);
      return;
    }

    const accountErrors = validateSection('account');
    if (accountErrors.length) {
      revealSection('account', 'account');
      setAlert('Please fix the highlighted fields in Account Creation.', 'error');
      autoScrollToErrors(accountErrors);
      return;
    }

    const benefitsErrors = isAdminAccount() ? [] : validateSection('benefits'); // (an administrator has no Documents step)
    if (benefitsErrors.length) {
      revealSection('employee', 'benefits');
      setAlert('Please fix the highlighted fields in Benefits & Government Information.', 'error');
      autoScrollToErrors(benefitsErrors);
      return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop';
    overlay.innerHTML = `
      <div class="submit-status-card" role="dialog" aria-modal="true">
        <div class="submit-icon-ring"><i class="bi bi-arrow-repeat"></i></div>
        <p class="submit-status-title">Submitting employee registration...</p>
        <p class="submit-status-subtitle">Please wait while we process your information.</p>
        <span class="submit-processing-pill"><span class="spinner"></span>Processing</span>
      </div>
    `;
    document.body.appendChild(overlay);

    // (nothing from the Documents step for an administrator, even if it was filled in before the role was changed)
    const adminAccount = isAdminAccount(), keptDocuments = adminAccount ? {} : state.documents;
    // (an administrator or developer: the boxes it does not show are sent empty - ADMIN_HIDDEN)
    const shown = (value) => (adminAccount ? '' : value);
    const payload = {
      // (the name shown everywhere: first and last, the middle name kept on its own - owner 2026-10-20: "keep the middle but
      // dont display it")
      fullName: [getInputValue('firstName'), getInputValue('lastName'), getInputValue('suffix')]
        .filter(Boolean)
        .join(' '),
      firstName: getInputValue('firstName'),
      middleName: getInputValue('middleName'),
      lastName: getInputValue('lastName'),
      suffix: getInputValue('suffix'),
      age: shown(getInputValue('age')),
      birthDate: shown(getInputValue('birthDate')),
      gender: shown(document.querySelector('input[name="gender"]:checked')?.value || 'Male'),
      civilStatus: shown(getInputValue('civilStatus')),
      username: getInputValue('username'),
      email: getInputValue('emailAddress'),
      employeeNumber: getInputValue('employeeId'),
      contactNumber: shown(getInputValue('mobileNumber')),
      address: shown(getInputValue('addressField')),
      emergencyContact: shown(getInputValue('emergencyContactName')),
      emergencyNumber: shown(getInputValue('emergencyContactNumber')),
      emergencyRelationship: shown(getInputValue('emergencyRelationship')),
      tin: adminAccount ? '' : getInputValue('tinNumber'),
      philhealth: adminAccount ? '' : getInputValue('philhealthNumber'),
      pagibig: adminAccount ? '' : getInputValue('pagibigNumber'),
      sss: adminAccount ? '' : getInputValue('sssNumber'),
      role: isAdminAccount() ? 'admin' : 'employee',
      isDeveloper: isDeveloperAccount(),
      position: isAdminAccount() ? '' : (document.getElementById('position')?.value || ''),
      dateHired: shown(getInputValue('dateHired')),
      employmentStatus: getInputValue('employmentStatus') || 'Active',
      nbiFileName: keptDocuments.nbiClearance?.name || '',
      nbiFileData: keptDocuments.nbiClearance ? await fileToDataUrl(keptDocuments.nbiClearance) : '',
      barangayClearanceFileName: keptDocuments.barangayClearance?.name || '',
      barangayClearanceData: keptDocuments.barangayClearance ? await fileToDataUrl(keptDocuments.barangayClearance) : '',
      policeClearanceFileName: keptDocuments.policeClearance?.name || '',
      policeClearanceData: keptDocuments.policeClearance ? await fileToDataUrl(keptDocuments.policeClearance) : '',
      resumeFileName: keptDocuments.resume?.name || '',
      resumeFileData: keptDocuments.resume ? await fileToDataUrl(keptDocuments.resume) : '',
      file201FileName: keptDocuments.file201?.name || '',
      file201FileData: keptDocuments.file201 ? await fileToDataUrl(keptDocuments.file201) : ''
    };

    await new Promise((resolve) => setTimeout(resolve, 1000));

    try {
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || 'Unable to register employee.');
      }
      localStorage.removeItem('employeeRegistrationDraft');
      const createdName = payload.fullName || 'the employee', createdUsername = payload.username || '';
      resetRegistration();
      setActiveTab('employee');
      setAlert(result.message || 'Employee account created successfully! The admin can view it in the Employees list.', 'success');
      // the one-time password, shown once (2026-10-20); inside the Employees page's window, Done then closes it (that
      // page reloads its list - it used to close at once, before anything could be read)
      const embedded = document.documentElement.classList.contains('registration-embedded');
      const finished = () => { if (embedded) window.parent.postMessage({type:'employee-created'}, location.origin); };
      if (result.firstPassword) showFirstPassword({ name: createdName, username: createdUsername, code: result.firstPassword, days: result.firstPasswordDays || 7 }, finished);
      else finished();
    } catch (error) {
      setAlert(error.message, 'error');
    } finally {
      if (overlay.parentNode) {
        document.body.removeChild(overlay);
      }
    }
  };

  // The government-number fields put their dashes in as they are typed (gov-numbers.js); a "Format:" warning left
  // by Save goes away as soon as the number is whole.
  const bindGovernmentNumbers = () => {
    if (!window.GovNumbers) return;
    [['tinNumber', 'tin'], ['sssNumber', 'sss'], ['philhealthNumber', 'philhealth'], ['pagibigNumber', 'pagibig']].forEach(([id, kind]) => {
      const input = document.getElementById(id);
      GovNumbers.attach(input, kind, (value) => { if (GovNumbers.complete(kind, value)) clearInvalid(input); });
    });
  };

  const initialize = () => {
    setupWizard();
    loadDraft();
    buildEmployeeId();
    attachDocumentListeners();
    bindGovernmentNumbers();
    bindFieldUpdates();
    document.getElementById('roleField').addEventListener('change', showRoleNeeds);
    showRoleNeeds();
    updatePasswordStrengthLabel();
    const activeSection = localStorage.getItem('employeeRegistrationActiveSection') || 'personal';
    if (activeSection === 'account') {
      setActiveTab('account');
    } else {
      setActiveTab('employee');
    }
  };

  initialize();
});

// Accessibility spin animation
const style = document.createElement('style');
style.textContent = '@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }';
document.head.appendChild(style);
