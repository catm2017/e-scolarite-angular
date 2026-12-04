import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MatTableDataSource } from '@angular/material/table';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BreadcrumbComponent } from '@shared/components/breadcrumb/breadcrumb.component';
import { ColumnDefinition, MasterTableComponent } from '@shared/components/master-table/master-table.component';
import {
  InstituteView,
  InstituteWorkspaceService,
} from './institute-workspace.service';
import { PrimaryWorkspaceService } from '../primary-school/primary-workspace.service';
import { UtilisationSalleApi, SeancesEnseignantInstitutApi, BlocageSuppressionEnseignantApi, BlocageSuppressionTuteurApi, BornePointageInstitutApi, CampusInstitut, CentralApiService, CompteCandidatInstitut, DossierTuteurInstitutApi, EnfantDossierTuteurInstitutApi, FactureSouscriptionInstitut, FonctionnaliteSouscription, MembreEquipeInstitut, PackageSouscription, ParametresInstitut, PermissionInstitutApi, PointageInstitutApi, RoleInstitutApi, SalleInstitut, SouscriptionInstitut, TableauBordInstitutApi, TuteurEtablissementApi, TraceInstitut, TypeSouscription, UtilisateurInstitutApi } from '../central-api.service';
import {
  FILTRES_SEANCES_ENSEIGNANT, FiltreSeancesEnseignant, SeanceEnseignantApi,
  colonnesSeancesEnseignant, compterSeances, filtrerSeances, formaterDuree, lignesSeances, sourceTableauSeances,
} from '../teacher-sessions';
import { AppToastService } from '@core/service/app-toast.service';
import { TemplateMultiselectDirective } from '@shared/directives/template-multiselect.directive';
import { StudentTransfersComponent } from './student-transfers/student-transfers.component';
import { AdmissionsInstitutComponent } from './admissions-institut/admissions-institut.component';
import QRCode from 'qrcode';
import { environment } from '../../../environments/environment';

interface Establishment {
  id: string | null;
  workspaceId?: string | null;
  code: string;
  type: string;
  name: string;
  icon: string;
  color: string;
  learners: string;
  campuses: number;
  levels: string;
  status: 'Actif' | 'Non activé';
  active: boolean;
}

interface SubscriptionType {
  id: string | null;
  typeId: string;
  code: string;
  type: string;
  icon: string;
  description: string;
  modules: string[];
  price: number;
  enabled: boolean;
  learnerCount: number;
  staffCount: number;
  functionalities: FonctionnaliteSouscription[];
}

interface Campus {
  id: string;
  code: string;
  name: string;
  city: string;
  establishments: number;
  rooms: number;
  status: string;
  phone: string | null;
}

interface InstituteDirectoryRow {
  id?: string;
  matricule?: string;
  identifier?: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  secondaryPhone?: string;
  address?: string;
  gender?: 'F' | 'M';
  birthDate?: string;
  birthPlace?: string;
  hireDate?: string;
  contractType?: string;
  emergencyContact?: string;
  emergencyPhone?: string;
  diploma?: string;
  experience?: number | null;
  salaryMode?: 'Mensuel' | 'Horaire';
  salary?: number | null;
  hourlyRate?: number | null;
  type?: string;
  role?: string;
  function?: string;
  subject?: string;
  establishment?: string;
  typeEtablissement?: string;
  classe?: string;
  anneeScolaire?: string;
  scope?: string;
  campus?: string;
  status: string;
  campusIds?: string[];
  establishmentIds?: string[];
  numberOfChildren?: number;
}

interface CompteCandidatRow extends InstituteDirectoryRow {
  candidateType: CompteCandidatInstitut['type'];
  eligible: boolean;
}

interface InstituteSpaceRow {
  id: string;
  campusId: string;
  reference: string;
  name: string;
  type: string;
  campus: string;
  capacity: string;
  description: string;
  status: string;
}

interface InstituteSpaceForm {
  campusId: string;
  code: string;
  name: string;
  type: string;
  capacity: number | null;
  description: string;
  status: 'disponible' | 'indisponible' | 'maintenance';
}

type StaffRecordTab = 'identity' | 'assignment' | 'access';
type TeacherRecordTab = 'identity' | 'teaching' | 'sessions' | 'access';
type UserRecordTab = 'roles' | 'scope' | 'security' | 'activity';

interface TraceSetting {
  type: string;
  description: string;
  actions: boolean;
  authentications: boolean;
  updatedAt: string;
}

interface PermissionDefinition {
  id?: string;
  code: string;
  label: string;
  module: string;
  description: string;
}

interface InstituteRole {
  id: string;
  code?: string;
  label: string;
  description: string;
  users: number;
  permissions: string[];
}

@Component({
  selector: 'app-institute-console',
  imports: [RouterLink, BreadcrumbComponent, FormsModule, MasterTableComponent, DatePipe, DecimalPipe, TemplateMultiselectDirective, StudentTransfersComponent, AdmissionsInstitutComponent],
  templateUrl: './institute-console.component.html',
  styleUrl: './institute-console.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstituteConsoleComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly workspace = inject(InstituteWorkspaceService);
  readonly primaryWorkspace = inject(PrimaryWorkspaceService);
  private readonly api = inject(CentralApiService);
  private readonly toast = inject(AppToastService);
  readonly activeView = this.workspace.activeView;
  readonly establishments = signal<Establishment[]>([]);
  private readonly establishmentsCatalogue = signal<Establishment[]>([]);
  readonly availableUserEstablishments = computed(() => this.establishmentsCatalogue().filter((item) => item.active && !!item.workspaceId));
  private readonly establishmentsAccessEffect = effect(() => {
    const catalogue = this.establishmentsCatalogue();
    const acces = this.api.accesUtilisateur();
    if (!catalogue.length) return;
    if (!acces || acces.administrateur || acces.acces_tous_etablissements) {
      this.establishments.set(catalogue);
      return;
    }
    this.establishments.set(catalogue.filter((item) => item.workspaceId && acces.etablissement_ids.includes(item.workspaceId)));
  });
  readonly instituteName = signal('Institut');
  readonly connectedUserName = signal('');
  readonly subscriptionLoading = signal(false);
  readonly subscriptionDurationDays = signal(30);
  readonly subscriptionSaving = signal(false);
  readonly subscriptionInterruptModalOpen = signal(false);

  definirDureeOffreSurMesure(value: number | string): void {
    const duree = Number(value);
    this.subscriptionDurationDays.set(Number.isFinite(duree) ? Math.min(90, Math.max(1, duree)) : 1);
  }
  readonly subscriptionStatus = signal<string | null>(null);
  readonly subscriptionDaysRemaining = signal<number | null>(null);
  readonly subscriptionInvoices = signal<FactureSouscriptionInstitut[]>([]);
  readonly subscriptionInvoicesSource = new MatTableDataSource<FactureSouscriptionInstitut & { etat_paiement: string }>();
  readonly subscriptionError = signal<string | null>(null);
  readonly subscriptionSuccess = signal<string | null>(null);
  readonly dashboardLoading = signal(false);
  readonly dashboard = signal<TableauBordInstitutApi | null>(null);
  readonly backendRefreshing = signal(false);
  readonly instituteSettingsLoading = signal(false);
  readonly instituteSettingsSaving = signal(false);
  readonly instituteLogoPreview = signal<string | null>(null);
  private instituteLogoFile: File | null = null;
  instituteSettingsForm: ParametresInstitut = {
    nom: '', logo_url: null, domaine: null,
    format_matricule_eleve: 'ELE-{ANNEE}-{SEQUENCE}',
    format_matricule_enseignant: 'ENS-{ANNEE}-{SEQUENCE}',
    format_matricule_personnel: 'PER-{ANNEE}-{SEQUENCE}',
  };
  readonly selectedSubscriptionType = signal<SubscriptionType | null>(null);
  readonly activeEstablishmentsCount = computed(() => this.establishments().filter((item) => item.active).length);
  readonly activeEstablishments = computed(() => this.establishments().filter((item) => item.active));
  readonly subscriptionInvoicesColumns: ColumnDefinition[] = [
    { def: 'numero', label: 'Référence', type: 'text', visible: true, sortable: true },
    { def: 'montant_ttc', label: 'Montant', type: 'number', visible: true, sortable: true },
    { def: 'emise_at', label: 'Émise le', type: 'date', visible: true, sortable: true },
    { def: 'echeance_at', label: 'Échéance', type: 'date', visible: true, sortable: true },
    { def: 'etat_paiement', label: 'État', type: 'status', visible: true, sortable: true, statusBadgeMap: { Payé: 'badge badge-solid-green', 'À régler': 'badge badge-solid-red' } },
  ];

  readonly campuses = signal<Campus[]>([]);
  readonly pointages = signal<PointageInstitutApi[]>([]);
  readonly bornesPointage = signal<BornePointageInstitutApi[]>([]);
  readonly pointagesLoading = signal(false);
  readonly pointagesError = signal<string | null>(null);
  readonly pointagesResume = signal({ total: 0, complets: 0, incomplets: 0, en_attente: 0, enseignants: 0, personnels: 0 });
  readonly pointageFilterCampus = signal('');
  readonly pointageFilterEtablissement = signal('');
  readonly pointageFilterProfil = signal('');
  readonly pointageFilterStatut = signal('');
  readonly pointageFilterRecherche = signal('');
  readonly pointageFilterDateDebut = signal('');
  readonly pointageFilterDateFin = signal('');
  readonly pointageBorneCampus = signal('');
  readonly pointageBorneLabel = signal('Entrée principale');
  readonly pointageBorneSaving = signal(false);
  readonly pointageQrToken = signal<string | null>(null);
  readonly pointageQrBorneId = signal<string | null>(null);
  readonly pointageQrImage = signal<string | null>(null);
  readonly pointageQrPosterImage = signal<string | null>(null);
  readonly pointageQrLabel = signal('');
  readonly pointageQrCampus = signal('');
  readonly pointageQrRegenerationBorne = signal<BornePointageInstitutApi | null>(null);
  readonly pointagesDataSource = new MatTableDataSource<Record<string, unknown>>([]);
  readonly pointagesColumns: ColumnDefinition[] = [
    { def: 'nom_complet', label: 'Collaborateur', type: 'nameWithImage', visible: true, sortable: true },
    { def: 'matricule', label: 'Matricule', type: 'text', visible: true, sortable: true },
    { def: 'profil_label', label: 'Profil', type: 'text', visible: true, sortable: true },
    { def: 'campus', label: 'Campus', type: 'text', visible: true, sortable: true },
    { def: 'date_pointage', label: 'Date', type: 'dateCard', visible: true, sortable: true },
    { def: 'heure_entree', label: 'Entrée', type: 'text', visible: true },
    { def: 'heure_sortie', label: 'Sortie', type: 'text', visible: true },
    { def: 'duree', label: 'Durée', type: 'text', visible: true },
    { def: 'statut_label', label: 'État', type: 'status', visible: true, statusBadgeMap: { Complet: 'badge badge-solid-green', Incomplet: 'badge badge-solid-orange', 'Régularisation en attente': 'badge badge-solid-blue', Régularisé: 'badge badge-solid-green' } },
  ];
  readonly campusCount = computed(() => this.campuses().length);
  readonly roomCount = computed(() => this.campuses().reduce((total, campus) => total + campus.rooms, 0));
  readonly campusSaving = signal(false);
  readonly campusError = signal<string | null>(null);
  readonly editingCampusId = signal<string | null>(null);

  readonly campusFormOpen = signal(false);
  campusForm = { name: '', address: '' };

  readonly userCategory = signal<'all' | 'teachers' | 'staff' | 'guardians' | 'learners'>('all');
  readonly userRows: InstituteDirectoryRow[] = [
    { matricule: 'ENS-001', name: 'Mamadou Ngom', email: 'mamadou.ngom@joyau.sn', type: 'Enseignant', role: 'Enseignant de mathématiques', scope: 'École primaire · Keur Massar', status: 'Actif' },
    { matricule: 'ENS-002', name: 'Aïssatou Kane', email: 'aissatou.kane@joyau.sn', type: 'Enseignant', role: 'Enseignante de français', scope: 'Collège · Dakar Plateau', status: 'Actif' },
    { matricule: 'PER-001', name: 'Khadija Diop', email: 'khadija.diop@joyau.sn', type: 'Personnel', role: 'Secrétaire générale', scope: 'Institut · Keur Massar', status: 'Actif' },
    { matricule: 'PER-002', name: 'Ousmane Ba', email: 'ousmane.ba@joyau.sn', type: 'Personnel', role: 'Comptable', scope: 'Institut · Dakar Plateau', status: 'Actif' },
    { matricule: 'TUT-001', name: 'Mariam Diallo', email: 'mariam.diallo@example.sn', type: 'Tuteur', role: 'Compte famille', scope: 'École primaire · Keur Massar', status: 'Actif' },
    { matricule: 'TUT-002', name: 'Cheikh Seck', email: 'cheikh.seck@example.sn', type: 'Tuteur', role: 'Compte famille', scope: 'Lycée · Rufisque', status: 'Invitation envoyée' },
    { matricule: 'ELV-001', name: 'Aïssatou Ba', email: 'aissatou.ba@example.sn', type: 'Élève', role: 'Portail apprenant', scope: 'CM2 A · Keur Massar', status: 'Actif' },
    { matricule: 'ETU-001', name: 'Ibrahima Sow', email: 'ibrahima.sow@example.sn', type: 'Élève', role: 'Portail apprenant', scope: 'Université · Dakar Plateau', status: 'Actif' },
  ];
  readonly staffRows: InstituteDirectoryRow[] = [
    { matricule: 'PER-001', name: 'Khadija Diop', email: 'khadija.diop@joyau.sn', phone: '77 321 45 67', function: 'Secrétaire générale', campus: 'Keur Massar', status: 'Actif' },
    { matricule: 'PER-002', name: 'Ousmane Ba', email: 'ousmane.ba@joyau.sn', phone: '76 211 08 36', function: 'Comptable', campus: 'Dakar Plateau', status: 'Actif' },
    { matricule: 'PER-003', name: 'Ndeye Awa Sène', email: 'ndeyeawa.sene@joyau.sn', phone: '78 536 19 42', function: 'Surveillante générale', campus: 'Rufisque', status: 'En congé' },
  ];
  readonly teacherRows: InstituteDirectoryRow[] = [
    { matricule: 'ENS-001', name: 'Mamadou Ngom', email: 'mamadou.ngom@joyau.sn', phone: '77 111 45 90', subject: 'Arabe et mémorisation', establishment: 'Daara', campus: 'Keur Massar', status: 'Actif' },
    { matricule: 'ENS-002', name: 'Aïssatou Kane', email: 'aissatou.kane@joyau.sn', phone: '76 515 26 83', subject: 'Éveil et langage', establishment: 'Préscolaire', campus: 'Dakar Plateau', status: 'Actif' },
    { matricule: 'ENS-003', name: 'Cheikh Fall', email: 'cheikh.fall@joyau.sn', phone: '78 603 44 15', subject: 'Mathématiques', establishment: 'École primaire', campus: 'Keur Massar', status: 'Actif' },
    { matricule: 'ENS-004', name: 'Sokhna Faye', email: 'sokhna.faye@joyau.sn', phone: '77 794 31 26', subject: 'Français', establishment: 'Collège', campus: 'Dakar Plateau', status: 'Actif' },
    { matricule: 'ENS-005', name: 'Abdoulaye Touré', email: 'abdoulaye.toure@joyau.sn', phone: '76 485 67 32', subject: 'Sciences de la vie et de la terre', establishment: 'Lycée', campus: 'Rufisque', status: 'En congé' },
    { matricule: 'ENS-006', name: 'Coumba Ba', email: 'coumba.ba@joyau.sn', phone: '78 603 15 41', subject: 'Droit des affaires', establishment: 'Université', campus: 'Dakar Plateau', status: 'Actif' },
  ];
  readonly userDataSource = new MatTableDataSource<InstituteDirectoryRow>(this.userRows);
  readonly usersLoading = signal(false);
  readonly accountCandidateRows = signal<CompteCandidatRow[]>([]);
  readonly accountCandidateDataSource = new MatTableDataSource<CompteCandidatRow>([]);
  readonly accountCandidateCategory = signal<'all' | 'teachers' | 'staff' | 'guardians' | 'learners'>('all');
  readonly selectedAccountCandidates = signal<CompteCandidatRow[]>([]);
  readonly userCreationOpen = signal(false);
  readonly userCandidatesLoading = signal(false);
  readonly userCreationSaving = signal(false);
  readonly staffDataSource = new MatTableDataSource<InstituteDirectoryRow>(this.staffRows);
  readonly teacherDataSource = new MatTableDataSource<InstituteDirectoryRow>(this.teacherRows);
  readonly guardiansLoading = signal(false);
  readonly guardiansError = signal<string | null>(null);
  readonly guardianRows = signal<InstituteDirectoryRow[]>([]);
  readonly guardianDataSource = new MatTableDataSource<InstituteDirectoryRow>([]);
  readonly selectedGuardian = signal<InstituteDirectoryRow | null>(null);
  readonly guardianDetail = signal<DossierTuteurInstitutApi | null>(null);
  readonly guardianDetailLoading = signal(false);
  readonly guardianEditorOpen = signal(false);
  readonly guardianSaving = signal(false);
  guardianForm: InstituteDirectoryRow = this.emptyGuardianForm();
  readonly guardianChildrenDataSource = new MatTableDataSource<InstituteDirectoryRow>([]);
  readonly guardianColumns: ColumnDefinition[] = [
    { def: 'name', label: 'Tuteur', type: 'nameWithImage', visible: true, sortable: true },
    { def: 'phone', label: 'Téléphone', type: 'phone', visible: true, sortable: true },
    { def: 'email', label: 'Adresse e-mail', type: 'email', visible: true, sortable: true },
    { def: 'numberOfChildren', label: 'Enfants rattachés', type: 'number', visible: true, sortable: true },
    { def: 'status', label: 'Compte', type: 'status', visible: true, statusBadgeMap: { Actif: 'badge badge-solid-green', 'Invitation envoyée': 'badge badge-solid-blue', 'Sans compte': 'badge badge-solid-orange', Désactivé: 'badge badge-solid-red' } },
  ];
  readonly guardianChildrenColumns: ColumnDefinition[] = [
    { def: 'name', label: 'Élève', type: 'nameWithImage', visible: true, sortable: true },
    { def: 'matricule', label: 'Matricule', type: 'text', visible: true, sortable: true },
    { def: 'typeEtablissement', label: 'Cycle', type: 'text', visible: true, sortable: true },
    { def: 'classe', label: 'Classe', type: 'text', visible: true, sortable: true },
    { def: 'campus', label: 'Campus', type: 'text', visible: true, sortable: true },
    { def: 'anneeScolaire', label: 'Année scolaire', type: 'text', visible: true, sortable: true },
    { def: 'status', label: 'Inscription', type: 'status', visible: true, statusBadgeMap: { Active: 'badge badge-solid-green' } },
  ];
  readonly membresEquipe = signal<MembreEquipeInstitut[]>([]);
  readonly subscriptionFeatureDataSource = new MatTableDataSource<FonctionnaliteSouscription>([]);
  readonly subscriptionFeatureColumns: ColumnDefinition[] = [
    { def: 'select', label: 'Sélection', type: 'check', sortable: false },
    { def: 'libelle', label: 'Fonctionnalité', type: 'text', sortable: true },
    { def: 'code', label: 'Référence', type: 'text', sortable: true },
    { def: 'prix_unitaire_jour', label: 'Par jour (F CFA)', type: 'number', sortable: true },
    { def: 'prix_unitaire_eleve', label: 'Par élève (F CFA)', type: 'number', sortable: true },
    { def: 'prix_unitaire_personnel', label: 'Par collaborateur (F CFA)', type: 'number', sortable: true },
  ];
  readonly spaceRows = signal<InstituteSpaceRow[]>([]);
  readonly spaceDataSource = new MatTableDataSource<InstituteSpaceRow>([]);
  readonly spacesLoading = signal(false);
  readonly spaceSaving = signal(false);
  readonly spaceFormOpen = signal(false);
  readonly editingSpaceId = signal<string | null>(null);
  readonly spaceError = signal<string | null>(null);
  spaceForm: InstituteSpaceForm = this.emptySpaceForm();
  readonly selectedTeacherEstablishment = signal('all');
  readonly selectedStaffCampus = signal('all');
  readonly selectedSpaceCampus = signal('all');
  readonly staffEditorOpen = signal(false);
  readonly teacherEditorOpen = signal(false);
  readonly selectedStaffRecord = signal<InstituteDirectoryRow | null>(null);
  readonly selectedTeacherRecord = signal<InstituteDirectoryRow | null>(null);
  readonly staffRecordTab = signal<StaffRecordTab>('identity');
  readonly teacherRecordTab = signal<TeacherRecordTab>('identity');
  /** Séances de l'enseignant ouvert, tous cycles et campus visibles confondus. */
  readonly teacherSessions = signal<SeancesEnseignantInstitutApi | null>(null);
  readonly teacherSessionsLoading = signal(false);
  readonly teacherSessionsError = signal<string | null>(null);
  readonly teacherSessionFilter = signal<FiltreSeancesEnseignant>('toutes');
  readonly teacherSessionRows = computed(() =>
    filtrerSeances(this.teacherSessions()?.seances ?? [], this.teacherSessionFilter()));
  readonly filtresSeancesEnseignant = FILTRES_SEANCES_ENSEIGNANT;
  readonly teacherSessionColumns = colonnesSeancesEnseignant(true);
  readonly teacherSessionDataSource = sourceTableauSeances();
  private readonly synchroniserTableauSeances = effect(() => {
    this.teacherSessionDataSource.data = lignesSeances(this.teacherSessionRows());
  });
  protected readonly formaterDuree = formaterDuree;
  private seancesEnseignantDemande = '';
  readonly selectedUserRecord = signal<InstituteDirectoryRow | null>(null);
  readonly userRecordTab = signal<UserRecordTab>('roles');
  readonly userRole = signal('Gestionnaire d’établissement');
  readonly userPermissions = signal<string[]>(['Consulter les dossiers', 'Gérer les inscriptions']);
  readonly userCampusAccessIds = signal<string[]>([]);
  readonly userEstablishmentAccessIds = signal<string[]>([]);
  readonly passwordResetSent = signal(false);
  readonly passwordResetModalOpen = signal(false);
  /** Modal de suppression d'un enseignant : confirmation, ou créneaux à libérer d'abord. */
  readonly teacherDeletion = signal<{
    record: InstituteDirectoryRow;
    type: 'enseignant' | 'personnel' | 'tuteur';
    etape: 'confirmation' | 'blocage';
    creneaux: string[];
    enCours: boolean;
  } | null>(null);
  /** Modal de suppression d'une salle : confirmation, ou créneaux à libérer d'abord. */
  readonly spaceDeletion = signal<{
    space: InstituteSpaceRow;
    etape: 'confirmation' | 'blocage';
    utilisations: string[];
    seancesAVenir: number;
    enCours: boolean;
  } | null>(null);
  /** Évite d'ouvrir deux vérifications si l'on clique plusieurs fois. */
  readonly teacherDeletionChecking = signal(false);
  readonly accountStatusModalOpen = signal(false);
  readonly pendingAccountStatus = signal<'actif' | 'suspendu' | null>(null);
  readonly userAssignedRoles = signal<string[]>([]);
  readonly userRoleAssignmentDraft = signal('');
  readonly userDirectPermissions = signal<string[]>([]);
  readonly selectedUserRolePermissionsId = signal<string | null>(null);
  readonly userDirectPermissionDataSource = new MatTableDataSource<PermissionDefinition>([]);
  readonly userRolePermissionsDataSource = new MatTableDataSource<PermissionDefinition>([]);
  readonly userScopeSaving = signal(false);
  readonly userSecuritySaving = signal(false);
  readonly passwordResetSending = signal(false);
  readonly roleManagementTab = signal<'roles' | 'permissions'>('roles');
  readonly roleFormOpen = signal(false);
  readonly roleSaving = signal(false);
  roleForm = { code: '', libelle: '', description: '' };
  readonly selectedRole = signal<InstituteRole | null>(null);
  readonly permissionSyncMessage = signal('Catalogue synchronisé le 28 août 2026 · 10:45');
  readonly permissionSpace = signal('all');
  readonly rolePermissionSpace = signal('all');
  readonly permissionCatalogue = signal<PermissionDefinition[]>([]);
  readonly permissionDataSource = new MatTableDataSource<PermissionDefinition>(this.permissionCatalogue());
  readonly rolePermissionDataSource = new MatTableDataSource<PermissionDefinition>(this.permissionCatalogue());
  readonly permissionSpaces = computed(() => ['all', ...Array.from(new Set(this.permissionCatalogue().map((permission) => permission.module).filter(Boolean))).sort((a, b) => a.localeCompare(b))]);
  readonly instituteRoles = signal<InstituteRole[]>([]);
  readonly traceConfigurationTab = signal<'journal' | 'settings'>('journal');
  readonly traceSettings = signal<TraceSetting[]>([
    { type: 'Administrateurs', description: 'Direction, responsables de campus et gestionnaires.', actions: true, authentications: true, updatedAt: '28 août 2026 · 09:30' },
    { type: 'Enseignants', description: 'Séances, présences, évaluations et cahier de texte.', actions: true, authentications: true, updatedAt: '28 août 2026 · 09:30' },
    { type: 'Personnel', description: 'Opérations administratives et financières autorisées.', actions: true, authentications: false, updatedAt: '27 août 2026 · 16:10' },
    { type: 'Tuteurs', description: 'Accès famille, paiements et consultations de dossier.', actions: false, authentications: true, updatedAt: '27 août 2026 · 16:10' },
    { type: 'Élèves', description: 'Accès au portail apprenant et consultations.', actions: false, authentications: false, updatedAt: '27 août 2026 · 16:10' },
  ]);
  readonly traceActionsEnabledCount = computed(() => this.traceSettings().filter((setting) => setting.actions).length);
  readonly traceAuthEnabledCount = computed(() => this.traceSettings().filter((setting) => setting.authentications).length);
  readonly tracesInstitut = signal<TraceInstitut[]>([]);
  readonly tracesInstitutSource = new MatTableDataSource<TraceInstitut>();
  readonly traceInstitutLoading = signal(false);
  readonly traceInstitutMeta = signal({ page: 1, par_page: 25, total: 0, dernier_page: 1 });
  readonly traceInstitutResume = signal({ actions: 0, connexions: 0, echecs: 0 });
  readonly traceInstitutFiltres = signal<{ modules: string[]; actions: Array<{ code: string; libelle: string }>; types_utilisateurs: Array<{ code: string; libelle: string }> }>({ modules: [], actions: [], types_utilisateurs: [] });
  readonly traceInstitutRecherche = signal('');
  readonly traceInstitutTypeUtilisateur = signal('');
  readonly traceInstitutModule = signal('');
  readonly traceInstitutAction = signal('');
  readonly traceInstitutSourceFiltre = signal('');
  readonly traceInstitutStatut = signal('');
  readonly traceInstitutDateDebut = signal('');
  readonly traceInstitutDateFin = signal('');
  readonly traceInstitutDetail = signal<TraceInstitut | null>(null);
  /** Onglet Activité du dossier utilisateur : journal de l'institut filtré sur ce compte. */
  readonly userActivitySource = new MatTableDataSource<TraceInstitut>();
  readonly userActivityLoading = signal(false);
  readonly userActivityError = signal<string | null>(null);
  readonly userActivityLoaded = signal(false);
  readonly userActivityTotals = signal({ total: 0, actions: 0, connexions: 0, echecs: 0 });
  private userActivityDemande = '';
  /** Nombre maximal d'événements affichés dans le dossier (le plus récent d'abord). */
  readonly userActivityLimite = 100;
  readonly tracesInstitutColumns: ColumnDefinition[] = [
    { def: 'survenu_at', label: 'Date', type: 'date', dateFormat: 'dd/MM/yyyy HH:mm', visible: true, sortable: true },
    { def: 'utilisateur', label: 'Utilisateur', type: 'text', visible: true, sortable: true },
    { def: 'type_utilisateur', label: 'Type', type: 'text', visible: true, sortable: true },
    { def: 'module', label: 'Module', type: 'text', visible: true, sortable: true },
    { def: 'action', label: 'Action', type: 'text', visible: true, sortable: true },
    { def: 'statut', label: 'Résultat', type: 'status', visible: true, sortable: true, statusBadgeMap: { reussi: 'badge badge-solid-green', echec: 'badge badge-solid-red' } },
    { def: 'actions', label: 'Détails', type: 'actionBtn', visible: true, sortable: false },
  ];
  staffForm: InstituteDirectoryRow = this.emptyStaffForm();
  teacherForm: InstituteDirectoryRow = this.emptyTeacherForm();
  readonly teacherInterventionTabs = computed(() =>
    this.subscriptionTypes()
      .filter((subscription) => subscription.enabled)
      .map((subscription) => ({
        label: subscription.type,
        count: this.teacherRows.filter((teacher) => teacher.establishment === subscription.type).length,
      })),
  );

  readonly userColumns: ColumnDefinition[] = [
    { def: 'matricule', label: 'Référence', type: 'text', visible: true },
    { def: 'identifier', label: 'Identifiant', type: 'text', visible: true },
    { def: 'name', label: 'Utilisateur', type: 'nameWithImage', visible: true },
    { def: 'phone', label: 'Téléphone', type: 'phone', visible: true },
    { def: 'email', label: 'Adresse e-mail', type: 'email', visible: true },
    { def: 'type', label: 'Type', type: 'text', visible: true },
    { def: 'role', label: 'Rôle', type: 'text', visible: true },
    { def: 'scope', label: 'Périmètre', type: 'text', visible: true },
    { def: 'status', label: 'Statut', type: 'status', visible: true, statusBadgeMap: { Actif: 'badge badge-solid-green', 'Invitation envoyée': 'badge badge-solid-blue', 'Désactivé': 'badge badge-solid-red' } },
    { def: 'actions', label: 'Actions', type: 'actionBtn', visible: true },
  ];
  readonly permissionColumns: ColumnDefinition[] = [
    { def: 'label', label: 'Permission', type: 'text', visible: true, sortable: true },
    { def: 'module', label: 'Espace', type: 'text', visible: true, sortable: true },
    { def: 'description', label: 'Description', type: 'text', visible: true },
  ];
  readonly rolePermissionColumns: ColumnDefinition[] = [
    { def: 'select', label: 'Sélection', type: 'check', visible: true },
    ...this.permissionColumns,
  ];
  readonly userDirectPermissionColumns: ColumnDefinition[] = [
    { def: 'select', label: 'Sélection', type: 'check', visible: true },
    ...this.permissionColumns,
  ];
  readonly accountCandidateColumns: ColumnDefinition[] = [
    { def: 'select', label: 'Sélection', type: 'check', visible: true },
    { def: 'matricule', label: 'Référence', type: 'text', visible: true },
    { def: 'name', label: 'Profil', type: 'nameWithImage', visible: true },
    { def: 'type', label: 'Type', type: 'text', visible: true },
    { def: 'email', label: 'Identifiant e-mail', type: 'text', visible: true },
    { def: 'phone', label: 'Téléphone / mot de passe', type: 'phone', visible: true },
    { def: 'status', label: 'Éligibilité', type: 'status', visible: true, statusBadgeMap: { 'Prêt à créer': 'badge badge-solid-green', 'E-mail ou téléphone à renseigner': 'badge badge-solid-orange' } },
  ];
  readonly staffColumns: ColumnDefinition[] = [
    { def: 'select', label: 'Sélection', type: 'check', visible: true },
    { def: 'matricule', label: 'Matricule', type: 'text', visible: true },
    { def: 'name', label: 'Personnel', type: 'nameWithImage', visible: true },
    { def: 'function', label: 'Fonction', type: 'text', visible: true },
    { def: 'phone', label: 'Téléphone', type: 'phone', visible: true },
    { def: 'campus', label: 'Campus', type: 'text', visible: true },
    { def: 'status', label: 'Statut', type: 'status', visible: true, statusBadgeMap: { Actif: 'badge badge-solid-green', 'En congé': 'badge badge-solid-orange' } },
    { def: 'actions', label: 'Actions', type: 'actionBtn', visible: true },
  ];
  readonly teacherColumns: ColumnDefinition[] = [
    { def: 'select', label: 'Sélection', type: 'check', visible: true },
    { def: 'matricule', label: 'Matricule', type: 'text', visible: true },
    { def: 'name', label: 'Enseignant', type: 'nameWithImage', visible: true },
    { def: 'establishment', label: 'Cycle', type: 'text', visible: true },
    { def: 'subject', label: 'Matière principale', type: 'text', visible: true },
    { def: 'phone', label: 'Téléphone', type: 'phone', visible: true },
    { def: 'campus', label: 'Campus', type: 'text', visible: true },
    { def: 'status', label: 'Statut', type: 'status', visible: true, statusBadgeMap: { Actif: 'badge badge-solid-green', 'En congé': 'badge badge-solid-orange' } },
    { def: 'actions', label: 'Actions', type: 'actionBtn', visible: true },
  ];
  readonly spaceColumns: ColumnDefinition[] = [
    { def: 'select', label: 'Sélection', type: 'check', visible: true },
    { def: 'reference', label: 'Référence', type: 'text', visible: true },
    { def: 'name', label: 'Salle ou espace', type: 'text', visible: true },
    { def: 'type', label: 'Type', type: 'text', visible: true },
    { def: 'campus', label: 'Campus', type: 'text', visible: true },
    { def: 'capacity', label: 'Capacité', type: 'text', visible: true },
    { def: 'status', label: 'État', type: 'status', visible: true, statusBadgeMap: { Disponible: 'badge badge-solid-green', Indisponible: 'badge badge-solid-red', Maintenance: 'badge badge-solid-orange' } },
    { def: 'actions', label: 'Actions', type: 'actionBtn', visible: true },
  ];

  readonly assetCategories = [
    { label: 'Matériel informatique', count: 248, value: '78,4 M F', icon: 'computer' },
    { label: 'Mobilier scolaire', count: 1830, value: '42,7 M F', icon: 'chair' },
    { label: 'Véhicules', count: 12, value: '96,0 M F', icon: 'directions_bus' },
    { label: 'Équipements pédagogiques', count: 426, value: '31,8 M F', icon: 'science' },
  ];

  readonly subscriptionTypes = signal<SubscriptionType[]>([]);
  readonly subscriptionPackages = signal<PackageSouscription[]>([]);
  readonly selectedPackageVersionId = signal<string | null>(null);
  readonly subscriptionMode = signal<'package' | 'custom'>('package');
  readonly selectedPackage = computed(() => this.subscriptionPackages()
    .find((item) => item.version_id === this.selectedPackageVersionId()) ?? null);

  readonly activeSubscriptionCount = computed(
    () => this.subscriptionTypes().flatMap((item) => item.functionalities).filter((item) => item.selectionnee).length,
  );
  readonly subscriptionCustomDailyAmount = computed(() => this.subscriptionTypes()
    .flatMap((type) => type.functionalities)
    .filter((feature) => feature.selectionnee)
    .reduce((total, feature) => total + feature.prix_unitaire_jour, 0));
  readonly subscriptionCustomLearnerAmount = computed(() => this.subscriptionTypes()
    .reduce((total, type) => total + type.functionalities
      .filter((feature) => feature.selectionnee)
      .reduce((subtotal, feature) => subtotal + (feature.prix_unitaire_eleve * type.learnerCount), 0), 0));
  readonly subscriptionCustomStaffAmount = computed(() => this.subscriptionTypes()
    .reduce((total, type) => total + type.functionalities
      .filter((feature) => feature.selectionnee)
      .reduce((subtotal, feature) => subtotal + (feature.prix_unitaire_personnel * type.staffCount), 0), 0));
  readonly subscriptionEstimatedTotal = computed(() => {
    const packageSouscription = this.selectedPackage();
    if (this.subscriptionMode() === 'package' && packageSouscription) {
      return packageSouscription.montant_estime;
    }
    return (this.subscriptionCustomDailyAmount() * this.subscriptionDurationDays())
      + this.subscriptionCustomLearnerAmount()
      + this.subscriptionCustomStaffAmount();
  });
  readonly subscriptionBillableLearners = computed(() => {
    const packageSouscription = this.selectedPackage();
    if (this.subscriptionMode() === 'package' && packageSouscription) return packageSouscription.nombre_eleves;
    return this.subscriptionTypes()
      .filter((type) => type.functionalities.some((feature) => feature.selectionnee))
      .reduce((total, type) => total + type.learnerCount, 0);
  });
  readonly subscriptionBillableStaff = computed(() => {
    const packageSouscription = this.selectedPackage();
    if (this.subscriptionMode() === 'package' && packageSouscription) return packageSouscription.nombre_personnels;
    return this.subscriptionTypes()
      .filter((type) => type.functionalities.some((feature) => feature.selectionnee))
      .reduce((total, type) => total + type.staffCount, 0);
  });
  readonly subscriptionCalculationLabel = computed(() => {
    const jours = this.subscriptionMode() === 'package'
      ? (this.selectedPackage()?.duree_jours ?? this.subscriptionDurationDays())
      : this.subscriptionDurationDays();
    const eleves = this.subscriptionBillableLearners();
    const collaborateurs = this.subscriptionBillableStaff();
    if (this.subscriptionMode() === 'package') {
      return `Calculé pour ${eleves} élève(s) et ${collaborateurs} enseignant(s) / personnel(s), avec un accès de ${jours} jours.`;
    }
    return `Inclut ${jours} jour(s) d’accès, les tarifs appliqués à ${eleves} élève(s) et à ${collaborateurs} enseignant(s) / personnel(s).`;
  });

  ngOnInit(): void {
    let premiereVue = true;
    this.route.paramMap.subscribe((params) => {
      const vue = params.get('vue');
      if (!vue) return;
      const precedente = this.activeView();
      const view = this.workspace.synchronizeFromUrl(`/institut/${vue}`);
      // Le menu latéral navigue par URL sans passer par setView : on charge
      // donc ici le journal dès qu'on arrive sur la page Traçabilité. Le
      // premier affichage est déjà couvert par chargerDonneesProtegees.
      if (!premiereVue && view === 'activity-log' && precedente !== view && this.workspace.canAccessView(view)) {
        this.chargerTracabiliteInstitut(1);
      }
      premiereVue = false;
    });
    const vueDemandee = this.route.snapshot.queryParamMap.get('vue');
    // Compatibilité des anciens liens /institut?vue=… : ils deviennent des
    // URLs réelles, donc un changement de menu réactive bien son composant.
    if (vueDemandee) {
      const view: InstituteView = vueDemandee === 'campuses'
        ? 'campuses'
        : vueDemandee === 'souscription'
          ? 'subscription'
          : 'overview';
      void this.router.navigateByUrl(this.workspace.cheminVue(view), { replaceUrl: true });
      return;
    }

    this.workspace.synchronizeFromUrl(this.router.url);
    this.chargerEspace();
  }

  private chargerEspace(): void {
    this.subscriptionLoading.set(true);
    this.subscriptionError.set(null);
    this.api.espaceInstitut().subscribe({
      next: (espace) => {
        this.instituteName.set(espace.institut.nom);
        this.connectedUserName.set(`${espace.user.prenom} ${espace.user.nom}`.trim());
        if (espace.annee_scolaire_courante) {
          this.primaryWorkspace.setCurrentAcademicYear(
            espace.annee_scolaire_courante.id,
            espace.annee_scolaire_courante.libelle,
          );
        }
        this.campuses.set(espace.campus.map((campus) => this.presenterCampus(campus)));
        this.establishmentsCatalogue.set(espace.etablissements.map((item) => this.presenterEtablissement(item)));
        // La souscription est vérifiée avant tout appel métier. Ainsi, une
        // souscription expirée n'entraîne ni chargement partiel, ni cascade
        // d'erreurs 403 dans l'interface.
        this.chargerSouscription(() => this.chargerDonneesProtegees());
      },
      error: (erreur: HttpErrorResponse) => {
        if (erreur.status === 401 || erreur.status === 419) {
          this.subscriptionLoading.set(false);
          this.backendRefreshing.set(false);
          return;
        }
        this.subscriptionError.set('Les données de votre institut ne sont pas disponibles pour le moment.');
        this.subscriptionLoading.set(false);
        this.backendRefreshing.set(false);
      },
    });
  }

  private chargerTableauBord(forceRefresh = false): void {
    this.dashboardLoading.set(true);
    this.api.tableauBordInstitut(forceRefresh).subscribe({
      next: ({ data }) => {
        this.dashboard.set(data);
        const effectifs = data.effectifs_etablissements ?? {};
        this.establishmentsCatalogue.update((items) => items.map((item) => ({
          ...item,
          learners: item.workspaceId ? String(effectifs[item.workspaceId] ?? 0) : '0',
        })));
        this.dashboardLoading.set(false);
      },
      error: () => this.dashboardLoading.set(false),
    });
  }

  chargerPointages(forceRefresh = false): void {
    this.pointagesLoading.set(true);
    this.pointagesError.set(null);
    this.api.pointagesInstitut({
      campus_id: this.pointageFilterCampus() || undefined,
      etablissement_id: this.pointageFilterEtablissement() || undefined,
      profil: this.pointageFilterProfil() || undefined,
      statut: this.pointageFilterStatut() || undefined,
      recherche: this.pointageFilterRecherche().trim() || undefined,
      date_debut: this.pointageFilterDateDebut() || undefined,
      date_fin: this.pointageFilterDateFin() || undefined,
    }, forceRefresh).subscribe({
      next: (result) => {
        this.pointages.set(result.data);
        this.pointagesResume.set(result.resume);
        this.bornesPointage.set(result.bornes);
        const borneAvecQr = result.bornes.find((borne) => borne.id === this.pointageQrBorneId() && borne.qr_jeton)
          ?? result.bornes.find((borne) => !!borne.qr_jeton);
        if (borneAvecQr?.qr_jeton) {
          this.afficherQrPointage(borneAvecQr.qr_jeton, borneAvecQr.libelle, borneAvecQr.campus, borneAvecQr.id);
        } else {
          this.pointageQrBorneId.set(null);
          this.pointageQrToken.set(null);
          this.pointageQrImage.set(null);
        }
        this.pointagesDataSource.data = result.data.map((item) => ({
          ...item,
          nom_complet: item.nom_complet,
          profil_label: item.profil === 'enseignant' ? 'Enseignant' : 'Personnel',
          heure_entree: this.heurePointage(item.heure_entree_at),
          heure_sortie: this.heurePointage(item.heure_sortie_at),
          duree: item.duree_minutes === null ? '—' : `${Math.floor(item.duree_minutes / 60)} h ${item.duree_minutes % 60} min`,
          statut_label: this.libelleStatutPointage(item.statut),
          status: this.libelleStatutPointage(item.statut),
        }));
        this.pointagesLoading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.pointagesLoading.set(false);
        this.pointagesError.set(error.error?.message ?? 'Les pointages ne sont pas disponibles pour le moment.');
      },
    });
  }

  heurePointage(valeur: string | null): string { return valeur ? valeur.substring(11, 16) : '—'; }
  libelleStatutPointage(statut: string): string { return ({ complet: 'Complet', incomplet: 'Incomplet', regularisation_en_attente: 'Régularisation en attente', regularise: 'Régularisé' } as Record<string, string>)[statut] ?? statut; }
  creerBornePointage(): void {
    if (!this.pointageBorneCampus() || !this.pointageBorneLabel().trim()) return;
    this.pointageBorneSaving.set(true);
    this.api.creerBornePointage(this.pointageBorneCampus(), this.pointageBorneLabel().trim()).subscribe({
      next: (result) => {
        this.pointageBorneSaving.set(false);
        this.afficherQrPointage(result.data.jeton, this.pointageBorneLabel().trim(), this.nomCampus(this.pointageBorneCampus()), result.data.borne_id);
        this.toast.success(result.message);
        this.chargerPointages(true);
      },
      error: (error) => { this.pointageBorneSaving.set(false); this.toast.error(error.error?.message ?? 'La borne n’a pas pu être créée.'); },
    });
  }
  regenererQrPointage(borne: BornePointageInstitutApi): void {
    this.pointageQrRegenerationBorne.set(borne);
  }

  annulerRegenerationQrPointage(): void {
    this.pointageQrRegenerationBorne.set(null);
  }

  confirmerRegenerationQrPointage(): void {
    const borne = this.pointageQrRegenerationBorne();
    if (!borne) return;
    this.api.regenererQrPointage(borne.id).subscribe({
      next: (result) => {
        this.pointageQrRegenerationBorne.set(null);
        this.afficherQrPointage(result.data.jeton, borne.libelle, borne.campus, result.data.borne_id);
        this.toast.success(result.message);
        this.chargerPointages(true);
      },
      error: (error) => this.toast.error(error.error?.message ?? 'Le QR code n’a pas pu être régénéré.'),
    });
  }

  afficherQrBorne(borne: BornePointageInstitutApi): void {
    if (!borne.qr_jeton) {
      this.toast.error('Ce QR code historique ne peut pas être réaffiché. Régénérez-le une seule fois pour obtenir un nouveau code imprimable.');
      return;
    }
    this.afficherQrPointage(borne.qr_jeton, borne.libelle, borne.campus, borne.id);
  }

  private nomCampus(campusId: string): string {
    return this.campuses().find((campus) => campus.id === campusId)?.name ?? 'Campus';
  }

  private afficherQrPointage(token: string, libelle: string, campus: string, borneId?: string): void {
    this.pointageQrToken.set(token);
    if (borneId) this.pointageQrBorneId.set(borneId);
    this.pointageQrLabel.set(libelle);
    this.pointageQrCampus.set(campus);
    this.pointageQrImage.set(null);
    this.pointageQrPosterImage.set(null);
    void QRCode.toDataURL(token, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#123f70', light: '#ffffff' },
    }).then((image) => {
      this.pointageQrImage.set(image);
      this.construireAfficheQr(image, libelle, campus);
    })
      .catch(() => this.toast.error('Le QR code n’a pas pu être généré.'));
  }

  private construireAfficheQr(qrImage: string, libelle: string, campus: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1500;
    const contexte = canvas.getContext('2d');
    if (!contexte) return;

    const dessiner = (logo: HTMLImageElement | null, qr: HTMLImageElement): void => {
      // Affiche claire, imprimable sur papier blanc : le bleu reste un accent
      // de marque et ne masque jamais le logo bleu E-Scolarité.
      contexte.fillStyle = '#ffffff';
      contexte.fillRect(0, 0, canvas.width, canvas.height);
      contexte.strokeStyle = '#d7eaf9';
      contexte.lineWidth = 4;
      contexte.strokeRect(56, 42, 1088, 1416);
      contexte.fillStyle = '#dff1ff';
      contexte.fillRect(56, 42, 1088, 12);
      contexte.fillStyle = '#1266c4';
      contexte.fillRect(56, 54, 12, 214);

      if (logo) {
        const ratio = Math.min(290 / logo.width, 145 / logo.height);
        contexte.drawImage(logo, 90, 76, logo.width * ratio, logo.height * ratio);
      } else {
        contexte.fillStyle = '#1266c4';
        contexte.font = '700 42px Arial';
        contexte.fillText('E-Scolarité', 90, 145);
      }
      contexte.textAlign = 'right';
      contexte.fillStyle = '#1266c4';
      contexte.font = '700 22px Arial';
      contexte.fillText(environment.publicUrl, 1080, 106);
      contexte.fillStyle = '#56718b';
      contexte.font = '600 23px Arial';
      contexte.fillText('Pensée pour les écoles.', 1080, 154);
      contexte.fillText('Conçue pour leur quotidien.', 1080, 190);

      contexte.textAlign = 'center';
      contexte.fillStyle = '#123f70';
      contexte.font = '800 34px Arial';
      contexte.fillText('POINTAGE DU PERSONNEL', 600, 365);
      contexte.fillStyle = '#eaf5ff';
      contexte.fillRect(340, 383, 520, 3);
      contexte.fillStyle = '#68809a';
      contexte.font = '500 24px Arial';
      contexte.fillText(`${campus} · ${libelle}`, 600, 408);
      contexte.fillStyle = '#1f5b91';
      contexte.font = '700 25px Arial';
      contexte.fillText('Scannez le QR code à l’arrivée et au départ de la journée.', 600, 468);
      contexte.textAlign = 'left';

      const margeQr = 150;
      contexte.drawImage(qr, margeQr, 560, 900, 900);
      contexte.fillStyle = '#1266c4';
      contexte.fillRect(56, 1460, 1088, 4);
      contexte.fillStyle = '#56718b';
      contexte.font = '600 21px Arial';
      contexte.fillText('Présence simplifiée  ·  Suivi fiable  ·  Gestion centralisée', 120, 1490);
      contexte.fillStyle = '#1266c4';
      contexte.font = '700 20px Arial';
      contexte.fillText(environment.publicUrl, 850, 1490);
      this.pointageQrPosterImage.set(canvas.toDataURL('image/png'));
    };

    const qr = new Image();
    qr.onload = () => {
      const logo = new Image();
      logo.onload = () => dessiner(logo, qr);
      logo.onerror = () => dessiner(null, qr);
      logo.src = 'assets/images/e-scolarite-logo.png';
    };
    qr.onerror = () => this.toast.error('L’affiche QR n’a pas pu être préparée.');
    qr.src = qrImage;
  }

  private chargerEquipe(): void {
    this.api.equipeInstitut().subscribe({
      next: ({ data }) => {
        this.membresEquipe.set(data);
        const personnel = data.filter((membre) => !membre.est_enseignant).map((membre) => this.presenterMembreEquipe(membre));
        const enseignants = data.filter((membre) => membre.est_enseignant).map((membre) => this.presenterMembreEquipe(membre));
        this.staffRows.splice(0, this.staffRows.length, ...personnel);
        this.teacherRows.splice(0, this.teacherRows.length, ...enseignants);
        this.staffDataSource.data = personnel;
        this.teacherDataSource.data = enseignants;
      },
      error: (erreur: HttpErrorResponse) => {
        if (erreur.status !== 401 && erreur.status !== 419) this.subscriptionError.set('La liste de l’équipe est momentanément indisponible.');
      },
    });
  }

  private chargerUtilisateurs(): void {
    this.usersLoading.set(true);
    this.api.utilisateursInstitut().subscribe({
      next: ({ data }) => {
        this.userRows.splice(0, this.userRows.length, ...data.map((item) => this.presenterUtilisateur(item)));
        this.selectUserCategory(this.userCategory());
        this.usersLoading.set(false);
      },
      error: () => {
        this.usersLoading.set(false);
        // Les données de démonstration restent visibles si le répertoire est temporairement indisponible.
      },
    });
  }

  chargerTuteurs(forceRefresh = false): void {
    this.guardiansLoading.set(true);
    this.guardiansError.set(null);
    if (forceRefresh) this.api.invaliderCache('institut:tuteurs');
    this.api.tuteursInstitut().subscribe({
      next: ({ data }) => {
        const rows = data.map((tuteur) => this.presenterTuteur(tuteur));
        this.guardianRows.set(rows);
        this.guardianDataSource.data = rows;
        this.guardiansLoading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.guardiansLoading.set(false);
        this.guardiansError.set(error.error?.message ?? 'La liste des tuteurs n’est pas disponible pour le moment.');
      },
    });
  }

  private presenterTuteur(tuteur: TuteurEtablissementApi): InstituteDirectoryRow {
    const statut = tuteur.statut_compte === 'actif'
      ? 'Actif'
      : tuteur.statut_compte === 'en_attente_activation'
        ? 'Invitation envoyée'
        : tuteur.statut_compte === 'suspendu'
          ? 'Désactivé'
          : 'Sans compte';
    return {
      id: tuteur.id,
      name: `${tuteur.prenom ?? ''} ${tuteur.nom ?? ''}`.trim(),
      firstName: tuteur.prenom,
      lastName: tuteur.nom,
      email: tuteur.email ?? undefined,
      phone: tuteur.telephone ?? undefined,
      secondaryPhone: tuteur.telephone_secondaire ?? undefined,
      address: tuteur.adresse ?? undefined,
      function: tuteur.profession ?? undefined,
      numberOfChildren: Number(tuteur.nombre_enfants ?? 0),
      type: 'Tuteur',
      role: 'Responsable légal',
      scope: `${Number(tuteur.nombre_enfants ?? 0)} enfant(s) rattaché(s)`,
      status: statut,
    };
  }

  viewGuardian(record: InstituteDirectoryRow): void {
    if (!record.id) return;
    this.selectedGuardian.set(record);
    this.guardianDetail.set(null);
    this.guardianChildrenDataSource.data = [];
    this.guardianDetailLoading.set(true);
    this.guardianEditorOpen.set(false);
    this.workspace.selectView('guardian-detail');
    this.api.dossierTuteurInstitut(record.id).subscribe({
      next: ({ data }) => {
        this.guardianDetail.set(data);
        this.guardianChildrenDataSource.data = data.enfants.map((enfant) => this.presenterEnfantTuteur(enfant));
        this.guardianDetailLoading.set(false);
      },
      error: (error) => {
        this.guardianDetailLoading.set(false);
        this.toast.error(error?.error?.message ?? 'Le dossier du tuteur n’a pas pu être chargé.');
      },
    });
  }

  startGuardianForm(record?: InstituteDirectoryRow): void {
    const source = record ?? this.selectedGuardian();
    if (!source) return;
    this.guardianForm = { ...source };
    this.guardianEditorOpen.set(true);
  }

  closeGuardianForm(): void {
    this.guardianEditorOpen.set(false);
  }

  saveGuardian(): void {
    const form = this.guardianForm;
    if (!form.id || !form.firstName?.trim() || !form.lastName?.trim() || !form.phone?.trim() || this.guardianSaving()) return;
    this.guardianSaving.set(true);
    this.api.modifierTuteurInstitut(form.id, {
      prenom: form.firstName.trim(),
      nom: form.lastName.trim(),
      telephone: form.phone.trim(),
      telephone_secondaire: form.secondaryPhone?.trim() || null,
      email: form.email?.trim() || null,
      profession: form.function?.trim() || null,
      adresse: form.address?.trim() || null,
    }).subscribe({
      next: (result) => {
        this.guardianSaving.set(false);
        this.guardianEditorOpen.set(false);
        this.toast.success(result.message);
        this.chargerTuteurs(true);
        this.viewGuardian({ ...this.selectedGuardian()!, ...form, name: `${form.firstName!.trim()} ${form.lastName!.trim()}`.trim() });
      },
      error: (error) => {
        this.guardianSaving.set(false);
        this.toast.error(error?.error?.message ?? 'Le dossier tuteur n’a pas pu être mis à jour.');
      },
    });
  }

  private emptyGuardianForm(): InstituteDirectoryRow {
    return { id: '', name: '', firstName: '', lastName: '', phone: '', secondaryPhone: '', email: '', function: '', address: '', status: 'Sans compte' };
  }

  private presenterEnfantTuteur(enfant: EnfantDossierTuteurInstitutApi): InstituteDirectoryRow {
    return {
      id: enfant.id,
      matricule: enfant.matricule,
      name: `${enfant.prenom} ${enfant.nom}`.trim(),
      firstName: enfant.prenom,
      lastName: enfant.nom,
      type: 'Élève',
      typeEtablissement: enfant.type_etablissement ?? '—',
      classe: enfant.classe ?? 'Classe non définie',
      campus: enfant.campus ?? '—',
      anneeScolaire: enfant.annee_scolaire ?? '—',
      status: enfant.statut_inscription === 'active' ? 'Active' : enfant.statut_inscription,
    };
  }

  private presenterUtilisateur(item: UtilisateurInstitutApi): InstituteDirectoryRow {
    const statut: Record<string, string> = {
      actif: 'Actif',
      en_attente_activation: 'Invitation envoyée',
      suspendu: 'Désactivé',
    };
    return {
      id: item.id,
      matricule: item.matricule ?? undefined,
      identifier: item.identifiant ?? undefined,
      name: `${item.prenom ?? ''} ${item.nom ?? ''}`.trim(),
      firstName: item.prenom,
      lastName: item.nom,
      email: item.email ?? undefined,
      phone: item.telephone ?? undefined,
      type: item.type,
      role: item.role,
      scope: item.scope,
      status: statut[item.statut] ?? item.statut,
    };
  }

  private chargerRolesPermissions(): void {
    this.api.rolesPermissionsInstitut().subscribe({
      next: ({ roles, permissions }) => {
        this.permissionCatalogue.set(permissions.map((permission: PermissionInstitutApi) => ({
          id: permission.id, code: permission.code, label: permission.libelle, module: permission.module, description: permission.description,
        })));
        this.instituteRoles.set(roles.map((role: RoleInstitutApi) => ({
          id: role.id, code: role.code, label: role.libelle, description: role.description, users: role.users, permissions: role.permissions,
        })));
        this.selectPermissionSpace(this.permissionSpace());
        this.selectRolePermissionSpace(this.rolePermissionSpace());
        this.actualiserTablesPermissionsUtilisateur();
      },
      error: () => { /* conserver le catalogue embarqué si le service est indisponible */ },
    });
  }

  private permissionsDeEspace(espace: string): PermissionDefinition[] {
    return espace === 'all'
      ? this.permissionCatalogue()
      : this.permissionCatalogue().filter((permission) => permission.module === espace);
  }

  selectPermissionSpace(espace: string): void {
    this.permissionSpace.set(espace);
    this.permissionDataSource.data = this.permissionsDeEspace(espace);
  }

  selectRolePermissionSpace(espace: string): void {
    this.rolePermissionSpace.set(espace);
    this.rolePermissionDataSource.data = this.permissionsDeEspace(espace);
  }

  permissionSpaceCount(espace: string): number {
    return espace === 'all' ? this.permissionCatalogue().length : this.permissionCatalogue().filter((permission) => permission.module === espace).length;
  }

  selectedRolePermissions(): PermissionDefinition[] {
    const role = this.selectedRole();
    return role ? this.permissionCatalogue().filter((permission) => role.permissions.includes(permission.code)) : [];
  }

  selectedRolePermissionsForCurrentSpace(): PermissionDefinition[] {
    const permissions = this.selectedRolePermissions();
    return this.rolePermissionSpace() === 'all'
      ? permissions
      : permissions.filter((permission) => permission.module === this.rolePermissionSpace());
  }

  setRolePermissionSelection(selection: PermissionDefinition[]): void {
    const role = this.selectedRole();
    if (!role) return;
    const visibles = this.permissionsDeEspace(this.rolePermissionSpace()).map((permission) => permission.code);
    const permissions = [
      ...role.permissions.filter((code) => !visibles.includes(code)),
      ...selection.map((permission) => permission.code),
    ];
    const next = { ...role, permissions: [...new Set(permissions)] };
    this.instituteRoles.update((roles) => roles.map((item) => item.id === role.id ? next : item));
    this.selectedRole.set(next);
  }

  enregistrerPermissionsRole(): void {
    const role = this.selectedRole();
    if (!role) return;
    this.api.enregistrerPermissionsRoleInstitut(role.id, role.permissions).subscribe({
      next: (result) => this.toast.success(result.message),
      error: () => this.toast.error('Les permissions du rôle n’ont pas pu être enregistrées.'),
    });
  }

  ouvrirFormulaireRole(): void {
    this.roleForm = { code: '', libelle: '', description: '' };
    this.roleFormOpen.set(true);
  }

  fermerFormulaireRole(): void { this.roleFormOpen.set(false); }

  creerRole(): void {
    if (!this.roleForm.code.trim() || !this.roleForm.libelle.trim() || this.roleSaving()) return;
    this.roleSaving.set(true);
    this.api.creerRoleInstitut({ code: this.roleForm.code.trim().toLowerCase(), libelle: this.roleForm.libelle.trim(), description: this.roleForm.description.trim() || undefined }).subscribe({
      next: (result) => { this.roleSaving.set(false); this.roleFormOpen.set(false); this.chargerRolesPermissions(); this.toast.success(result.message); },
      error: (error) => { this.roleSaving.set(false); this.toast.error(error?.error?.message ?? 'Le rôle n’a pas pu être créé.'); },
    });
  }

  private presenterMembreEquipe(membre: MembreEquipeInstitut): InstituteDirectoryRow {
    const rattachements = membre.rattachements ?? [];
    return {
      id: membre.id,
      matricule: membre.matricule,
      name: `${membre.prenom} ${membre.nom}`.trim(),
      firstName: membre.prenom,
      lastName: membre.nom,
      email: membre.email ?? undefined,
      phone: membre.telephone ?? undefined,
      address: membre.adresse ?? undefined,
      gender: membre.sexe ?? undefined,
      birthDate: membre.date_naissance ?? undefined,
      birthPlace: membre.lieu_naissance ?? undefined,
      hireDate: membre.date_embauche ?? undefined,
      contractType: membre.type_contrat ?? undefined,
      emergencyContact: membre.contact_urgence_nom ?? undefined,
      emergencyPhone: membre.contact_urgence_telephone ?? undefined,
      function: membre.fonction ?? undefined,
      subject: membre.specialite ?? membre.fonction ?? undefined,
      diploma: membre.diplome ?? undefined,
      experience: membre.experience_annees ?? null,
      salaryMode: membre.type_remuneration === 'horaire' ? 'Horaire' : 'Mensuel',
      salary: membre.montant_mensuel ?? null,
      hourlyRate: membre.montant_heure ?? null,
      establishment: [...new Set(rattachements.map((rattachement) => rattachement.type))].join(' · '),
      campus: [...new Set(rattachements.map((rattachement) => rattachement.campus))].join(' · '),
      scope: rattachements.map((rattachement) => `${rattachement.type} · ${rattachement.campus}`).join(' | '),
      status: membre.statut === 'actif' ? 'Actif' : membre.statut === 'conge' ? 'En congé' : membre.statut === 'suspendu' ? 'Suspendu' : membre.statut,
      campusIds: rattachements.map((rattachement) => rattachement.campus_id),
      establishmentIds: rattachements.map((rattachement) => rattachement.etablissement_id),
    };
  }

  private chargerDonneesProtegees(): void {
    this.chargerTableauBord();
    this.chargerPointages();
    this.chargerSalles();
    this.chargerEquipe();
    this.chargerTuteurs();
    this.chargerUtilisateurs();
    this.chargerRolesPermissions();
    this.chargerParametresInstitut();
    if (this.activeView() === 'activity-log') this.chargerTracabiliteInstitut();
  }

  private chargerSouscription(apresVerification?: () => void): void {
    this.api.souscriptionInstitut(Boolean(apresVerification)).subscribe({
      next: (souscription) => {
        const types = souscription.types.map((item) => this.presenterSouscription(item));
        this.subscriptionTypes.set(types);
        this.subscriptionPackages.set(souscription.packages ?? []);
        this.subscriptionStatus.set(souscription.statut);
        this.subscriptionDaysRemaining.set(souscription.jours_restants ?? null);
        this.selectedPackageVersionId.set(souscription.version_forfait_id ?? null);
        this.subscriptionMode.set(
          souscription.statut === 'actif' && !souscription.version_forfait_id ? 'custom' : 'package',
        );
        if (souscription.duree_jours) this.subscriptionDurationDays.set(souscription.duree_jours);
        this.selectedSubscriptionType.set(
          types.find((item) => item.enabled && item.functionalities.length > 0) ?? null,
        );
        this.rafraichirTableFonctionnalites();
        this.workspace.configureSubscriptionAccess(souscription.validee, souscription.fonctionnalites_actives);
        this.chargerFacturesSouscription();
        if (!souscription.validee) {
          const vueRegularisation = this.activeView() === 'subscription'
            || this.activeView() === 'subscription-invoices';
          if (!vueRegularisation) {
            void this.router.navigateByUrl(this.workspace.cheminVue('subscription'), { replaceUrl: true });
          }
          this.subscriptionLoading.set(false);
          if (this.backendRefreshing()) this.backendRefreshing.set(false);
          return;
        }
        apresVerification?.();
        this.subscriptionLoading.set(false);
        if (this.backendRefreshing()) {
          this.backendRefreshing.set(false);
          this.subscriptionSuccess.set('Les informations ont été réactualisées.');
        }
      },
      error: (erreur: HttpErrorResponse) => {
        if (erreur.status === 401 || erreur.status === 419) {
          this.subscriptionLoading.set(false);
          this.backendRefreshing.set(false);
          return;
        }
        this.subscriptionError.set('La souscription est momentanément indisponible.');
        this.subscriptionLoading.set(false);
        this.backendRefreshing.set(false);
      },
    });
  }

  private chargerFacturesSouscription(): void {
    this.api.facturesSouscriptionsInstitut().subscribe({
      next: ({ data }) => {
        this.subscriptionInvoices.set(data);
        this.subscriptionInvoicesSource.data = data.map((facture) => ({
          ...facture,
          etat_paiement: facture.statut === 'reglee' ? 'Payé' : 'À régler',
        }));
      },
      error: () => { this.subscriptionInvoicesSource.data = []; },
    });
  }

  actualiserDonneesBackend(): void {
    if (this.backendRefreshing()) return;
    this.api.invaliderCache('institut:');
    this.backendRefreshing.set(true);
    this.subscriptionError.set(null);
    this.subscriptionSuccess.set(null);
    this.chargerEspace();
  }

  private chargerParametresInstitut(): void {
    this.instituteSettingsLoading.set(true);
    this.api.parametresInstitut().subscribe({
      next: ({ data }) => {
        this.instituteSettingsForm = { ...data };
        this.instituteLogoPreview.set(data.logo_url);
        this.instituteLogoFile = null;
        this.instituteSettingsLoading.set(false);
      },
      error: () => {
        this.instituteSettingsLoading.set(false);
      },
    });
  }

  choisirLogoInstitut(event: Event): void {
    const fichier = (event.target as HTMLInputElement).files?.[0] ?? null;
    if (!fichier) return;
    this.instituteLogoFile = fichier;
    const lecteur = new FileReader();
    lecteur.onload = () => this.instituteLogoPreview.set(typeof lecteur.result === 'string' ? lecteur.result : null);
    lecteur.readAsDataURL(fichier);
  }

  enregistrerParametresInstitut(): void {
    if (this.instituteSettingsSaving() || !this.instituteSettingsForm.nom.trim()) return;
    const donnees = new FormData();
    donnees.append('nom', this.instituteSettingsForm.nom.trim());
    donnees.append('domaine', this.instituteSettingsForm.domaine?.trim() ?? '');
    donnees.append('format_matricule_eleve', this.instituteSettingsForm.format_matricule_eleve.trim());
    donnees.append('format_matricule_enseignant', this.instituteSettingsForm.format_matricule_enseignant.trim());
    donnees.append('format_matricule_personnel', this.instituteSettingsForm.format_matricule_personnel.trim());
    if (this.instituteLogoFile) donnees.append('logo', this.instituteLogoFile);
    this.instituteSettingsSaving.set(true);
    this.api.enregistrerParametresInstitut(donnees).subscribe({
      next: ({ message, data }) => {
        this.instituteSettingsSaving.set(false);
        this.instituteSettingsForm = { ...data };
        this.instituteLogoPreview.set(data.logo_url);
        this.instituteLogoFile = null;
        this.instituteName.set(data.nom);
        this.toast.success(message);
      },
      error: (error) => {
        this.instituteSettingsSaving.set(false);
        this.toast.error(error?.error?.message ?? 'Les paramètres de l’institut n’ont pas pu être enregistrés.');
      },
    });
  }

  chargerSalles(): void {
    this.spacesLoading.set(true);
    this.api.sallesInstitut().subscribe({
      next: (resultat) => {
        this.spacesLoading.set(false);
        this.spaceRows.set(resultat.data.map((salle) => this.presenterSalle(salle)));
        this.appliquerFiltreSalles();
      },
      error: (erreur: HttpErrorResponse) => {
        this.spacesLoading.set(false);
        if (erreur.status !== 401 && erreur.status !== 419) {
          this.toast.error(erreur.error?.message ?? 'Les salles et espaces n’ont pas pu être chargés.');
        }
      },
    });
  }

  private presenterEtablissement(item: Omit<TypeSouscription, 'fonctionnalites'>): Establishment {
    const presentation = this.presentationType(item.code);
    return {
      id: item.id,
      workspaceId: item.etablissement_id,
      code: item.code,
      type: item.type,
      name: item.nom,
      icon: presentation.icon,
      color: presentation.color,
      learners: '—',
      campuses: this.campusCount(),
      levels: presentation.levels,
      status: item.active ? 'Actif' : 'Non activé',
      active: item.active,
    };
  }

  private presenterCampus(campus: CampusInstitut): Campus {
    return {
      id: campus.id,
      code: campus.code,
      name: campus.nom,
      city: campus.adresse || 'Adresse non renseignée',
      establishments: campus.etablissements_count,
      rooms: campus.salles_count,
      status: campus.statut === 'actif' ? 'Actif' : 'Inactif',
      phone: campus.telephone,
    };
  }

  private presenterSalle(salle: SalleInstitut): InstituteSpaceRow {
    const statuts: Record<SalleInstitut['statut'], string> = {
      disponible: 'Disponible',
      indisponible: 'Indisponible',
      maintenance: 'Maintenance',
    };
    return {
      id: salle.id,
      campusId: salle.campus_id,
      reference: salle.code,
      name: salle.nom,
      type: salle.type,
      campus: salle.campus_nom,
      capacity: salle.capacite ? `${salle.capacite} places` : 'Non définie',
      description: salle.description ?? '',
      status: statuts[salle.statut],
    };
  }

  canOpenEstablishment(item: Establishment): boolean {
    // La carte doit toujours répondre au clic dès que l'établissement et un
    // campus sont disponibles. Le garde de route redirige ensuite clairement
    // vers Souscription lorsqu'un accès n'est pas encore actif.
    return item.active;
  }

  establishmentActionLabel(item: Establishment): string {
    if (!item.active) return 'Non activé';
    if (this.campusCount() === 0) return 'Ajoutez un campus';
    return 'Ouvrir l’espace';
  }

  private presenterSouscription(item: TypeSouscription): SubscriptionType {
    const presentation = this.presentationType(item.code);
    return {
      id: item.id,
      typeId: item.type_id,
      code: item.code,
      type: item.type,
      icon: presentation.icon,
      description: item.active ? 'Cycle activé lors de votre adhésion.' : 'Cycle non retenu dans votre adhésion.',
      modules: item.fonctionnalites.map((fonctionnalite) => fonctionnalite.libelle),
      price: item.fonctionnalites.reduce((total, fonctionnalite) => total + fonctionnalite.prix_mensuel, 0),
      enabled: item.active,
      learnerCount: item.nombre_eleves ?? 0,
      staffCount: item.nombre_personnels ?? 0,
      functionalities: item.fonctionnalites,
    };
  }

  private presentationType(code: string): { icon: string; color: string; levels: string } {
    const presentations: Record<string, { icon: string; color: string; levels: string }> = {
      daara: { icon: 'menu_book', color: '#287f6b', levels: 'Mémorisation du Coran' },
      prescolaire: { icon: 'toys', color: '#e28b4f', levels: 'Petite · Moyenne · Grande section' },
      primaire: { icon: 'school', color: '#36a37c', levels: 'CI à CM2' },
      college: { icon: 'menu_book', color: '#7b61c9', levels: '6e à 3e' },
      lycee: { icon: 'workspace_premium', color: '#d66f57', levels: 'Seconde à Terminale' },
      universite: { icon: 'account_balance', color: '#2779b9', levels: 'Licence · Master' },
      formation_professionnelle: { icon: 'engineering', color: '#a56a3f', levels: 'Diplômes · Certifications' },
    };
    return presentations[code] ?? { icon: 'account_balance', color: '#2f80ed', levels: 'À définir' };
  }

  openEstablishmentSpace(type: string): void {
    const establishment = this.establishments().find((item) => item.type === type);
    if (!establishment || !this.canOpenEstablishment(establishment)) return;
    const paths: Record<string, string> = {
      daara: '/institut/etablissements/daara/tableau-de-bord',
      prescolaire: '/institut/etablissements/prescolaire/tableau-de-bord',
      primaire: '/institut/etablissements/primaire/tableau-de-bord',
      college: '/institut/etablissements/college/tableau-de-bord',
      lycee: '/institut/etablissements/lycee/tableau-de-bord',
    };
    const path = paths[establishment.code];

    if (path) {
      const campusId = this.primaryWorkspace.selectedCampusId();
      void this.router.navigateByUrl(campusId ? `${path}?campus=${encodeURIComponent(campusId)}` : path);
      return;
    }

    this.setView('establishments');
  }

  setView(view: InstituteView): void {
    if (view === 'users') this.selectedUserRecord.set(null);
    if (view === 'roles') this.selectedRole.set(null);
    if (view === 'staff') this.selectedStaffRecord.set(null);
    if (view === 'teachers') this.selectedTeacherRecord.set(null);
    if (view === 'guardians') {
      this.selectedGuardian.set(null);
      this.guardianDetail.set(null);
      this.guardianChildrenDataSource.data = [];
    }
    this.workspace.selectView(view);
    if (view === 'activity-log' && this.workspace.canAccessView(view)) {
      this.chargerTracabiliteInstitut();
    }
  }

  openCampusForm(campus?: Campus): void {
    this.editingCampusId.set(campus?.id ?? null);
    this.campusForm = campus ? { name: campus.name, address: campus.city } : { name: '', address: '' };
    this.campusError.set(null);
    this.campusFormOpen.set(true);
  }

  closeCampusForm(): void {
    this.campusFormOpen.set(false);
    this.editingCampusId.set(null);
  }

  saveCampus(): void {
    const name = this.campusForm.name.trim();
    const address = this.campusForm.address.trim();
    const isUpdate = Boolean(this.editingCampusId());

    if (!name || !address) return;

    this.campusSaving.set(true);
    this.campusError.set(null);
    const requete = this.editingCampusId()
      ? this.api.mettreAJourCampusInstitut(this.editingCampusId()!, { nom: name, adresse: address })
      : this.api.creerCampusInstitut({ nom: name, adresse: address });
    requete.subscribe({
      next: (resultat) => {
        this.campuses.update((items) => {
          const existe = items.some((item) => item.id === resultat.data.id);
          const campus = this.presenterCampus(resultat.data);
          return (existe ? items.map((item) => item.id === campus.id ? campus : item) : [...items, campus])
            .sort((a, b) => a.name.localeCompare(b.name));
        });
        this.establishments.update((items) => items.map((item) => ({ ...item, campuses: this.campusCount() })));
        this.campusSaving.set(false);
        this.closeCampusForm();
        this.toast.success(isUpdate ? 'Le campus a été mis à jour.' : 'Le campus a été ajouté.');
      },
      error: (erreur) => {
        this.campusSaving.set(false);
        const message = erreur?.error?.message || 'Le campus n’a pas pu être créé. Vérifiez les informations puis réessayez.';
        this.campusError.set(message);
        this.toast.error(message);
      },
    });
  }

  selectUserCategory(category: 'all' | 'teachers' | 'staff' | 'guardians' | 'learners'): void {
    this.userCategory.set(category);
    const categoryLabel = category === 'all'
      ? null
      : category === 'teachers'
        ? 'Enseignant'
        : category === 'staff'
          ? 'Personnel'
          : category === 'guardians'
            ? 'Tuteur'
            : 'Élève';
    this.userDataSource.data = categoryLabel
      ? this.userRows.filter((user) => user.type === categoryLabel)
      : this.userRows;
  }

  openUserAccountCreation(): void {
    this.userCreationOpen.set(true);
    this.selectedAccountCandidates.set([]);
    this.loadAccountCandidates();
  }

  closeUserAccountCreation(): void {
    this.userCreationOpen.set(false);
    this.selectedAccountCandidates.set([]);
  }

  private loadAccountCandidates(): void {
    this.userCandidatesLoading.set(true);
    this.api.candidatsComptesInstitut().subscribe({
      next: ({ data }) => {
        this.accountCandidateRows.set(data.map((candidate) => this.presenterCompteCandidat(candidate)));
        this.selectAccountCandidateCategory(this.accountCandidateCategory());
        this.userCandidatesLoading.set(false);
      },
      error: () => { this.userCandidatesLoading.set(false); this.toast.error('Les profils sans compte ne sont pas disponibles pour le moment.'); },
    });
  }

  selectAccountCandidateCategory(category: 'all' | 'teachers' | 'staff' | 'guardians' | 'learners'): void {
    this.accountCandidateCategory.set(category);
    const type = category === 'teachers' ? 'enseignant' : category === 'staff' ? 'personnel' : category === 'guardians' ? 'tuteur' : category === 'learners' ? 'eleve' : null;
    this.accountCandidateDataSource.data = type
      ? this.accountCandidateRows().filter((candidate) => candidate.candidateType === type)
      : this.accountCandidateRows();
  }

  accountCandidateCount(category: 'all' | 'teachers' | 'staff' | 'guardians' | 'learners'): number {
    const type = category === 'teachers' ? 'enseignant' : category === 'staff' ? 'personnel' : category === 'guardians' ? 'tuteur' : category === 'learners' ? 'eleve' : null;
    return type ? this.accountCandidateRows().filter((candidate) => candidate.candidateType === type).length : this.accountCandidateRows().length;
  }

  setSelectedAccountCandidates(rows: CompteCandidatRow[]): void {
    this.selectedAccountCandidates.set(rows.filter((row) => row.eligible));
  }

  isAccountCandidateSelectionDisabled = (row: CompteCandidatRow): boolean => !row.eligible;

  createSelectedAccounts(): void {
    const rows = this.selectedAccountCandidates();
    if (!rows.length || this.userCreationSaving()) return;
    this.userCreationSaving.set(true);
    this.api.creerComptesInstitut(rows.map((row) => ({ id: row.id!, type: row.candidateType }))).subscribe({
      next: (result) => {
        this.userCreationSaving.set(false);
        this.closeUserAccountCreation();
        this.chargerUtilisateurs();
        this.toast.success(result.message);
        const notificationsEnEchec = result.data.filter((item) => item.notification_statut === 'echec').length;
        if (notificationsEnEchec) {
          this.toast.error(`${notificationsEnEchec} message(s) n’ont pas pu être envoyé(s). Le compte a bien été créé et pourra être notifié à nouveau depuis sa fiche.`);
        }
        if (result.erreurs.length) this.toast.error(result.erreurs[0].message);
      },
      error: (error) => {
        this.userCreationSaving.set(false);
        const details = Array.isArray(error?.error?.erreurs)
          ? error.error.erreurs.map((item: { message?: string }) => item.message).filter(Boolean).join(' ')
          : '';
        const validations = error?.error?.errors && typeof error.error.errors === 'object'
          ? Object.values(error.error.errors).flat().join(' ')
          : '';
        this.toast.error(details || validations || error?.error?.message || 'Les comptes n’ont pas pu être créés.');
      },
    });
  }

  private presenterCompteCandidat(candidate: CompteCandidatInstitut): CompteCandidatRow {
    const labels: Record<CompteCandidatInstitut['type'], string> = { personnel: 'Personnel', enseignant: 'Enseignant', tuteur: 'Tuteur', eleve: 'Élève' };
    return {
      id: candidate.id, matricule: candidate.matricule, name: `${candidate.prenom} ${candidate.nom}`.trim(),
      firstName: candidate.prenom, lastName: candidate.nom, email: candidate.email ?? undefined,
      phone: candidate.telephone ?? undefined, type: labels[candidate.type], candidateType: candidate.type,
      eligible: candidate.eligible, status: candidate.eligible ? 'Prêt à créer' : 'E-mail ou téléphone à renseigner',
    };
  }

  viewUser(record: InstituteDirectoryRow): void {
    this.selectedUserRecord.set(record);
    this.userRecordTab.set('roles');
    this.userActivitySource.data = [];
    this.userActivityLoaded.set(false);
    this.userActivityError.set(null);
    this.userActivityDemande = '';
    this.passwordResetSent.set(false);
    this.passwordResetModalOpen.set(false);
    this.accountStatusModalOpen.set(false);
    this.pendingAccountStatus.set(null);
    this.passwordResetSending.set(false);
    this.userRole.set(record.role || 'Gestionnaire d’établissement');
    this.userRoleAssignmentDraft.set('');
    this.userDirectPermissions.set([]);
    this.userAssignedRoles.set([]);
    this.userCampusAccessIds.set([]);
    this.userEstablishmentAccessIds.set([]);
    this.selectedUserRolePermissionsId.set(null);
    this.actualiserTablesPermissionsUtilisateur();
    this.setView('user-detail');
    if (!record.id) return;
    this.api.accesUtilisateurInstitut(record.id).subscribe({
      next: ({ data }) => {
        this.userAssignedRoles.set((data.role_ids ?? []).map(String));
        this.userDirectPermissions.set((data.permission_codes ?? []).map(String));
        this.userCampusAccessIds.set((data.campus_ids ?? []).map(String));
        this.userEstablishmentAccessIds.set((data.etablissement_ids ?? []).map(String));
        this.actualiserTablesPermissionsUtilisateur();
      },
      error: (error) => this.toast.error(error?.error?.message ?? 'Les autorisations de cet utilisateur n’ont pas pu être chargées.'),
    });
  }

  setUserRecordTab(tab: UserRecordTab): void {
    this.userRecordTab.set(tab);
    if (tab === 'activity') this.chargerActiviteUtilisateur();
  }

  /** Colonnes du journal sans l'utilisateur, déjà connu dans son dossier. */
  readonly userActivityColumns: ColumnDefinition[] = this.tracesInstitutColumns
    .filter((colonne) => colonne.def !== 'utilisateur' && colonne.def !== 'type_utilisateur');

  chargerActiviteUtilisateur(forcer = false): void {
    const userId = this.selectedUserRecord()?.id;
    if (!userId) return;
    if (!forcer && this.userActivityLoaded() && this.userActivityDemande === userId) return;
    this.userActivityDemande = userId;
    this.userActivityLoading.set(true);
    this.userActivityError.set(null);
    this.api.invaliderCache('institut:tracabilite:');
    this.api.tracabiliteInstitut({ utilisateur_id: userId, page: 1, par_page: this.userActivityLimite }).subscribe({
      next: (reponse) => {
        // Ignore la réponse si un autre dossier a été ouvert entre-temps.
        if (this.userActivityDemande !== userId) return;
        this.userActivitySource.data = reponse.data;
        this.userActivityTotals.set({ total: reponse.meta.total, ...reponse.resume });
        this.userActivityLoaded.set(true);
        this.userActivityLoading.set(false);
      },
      error: (erreur: HttpErrorResponse) => {
        if (this.userActivityDemande !== userId) return;
        this.userActivityLoading.set(false);
        this.userActivityError.set(erreur.error?.message ?? 'Le journal d’activité de ce compte est indisponible pour le moment.');
      },
    });
  }

  /** Ouvre le journal complet de l'institut, pré-filtré sur le nom de l'utilisateur. */
  ouvrirJournalCompletUtilisateur(): void {
    const user = this.selectedUserRecord();
    if (user) this.traceInstitutRecherche.set(user.name);
    this.setView('activity-log');
  }

  assignRoleToUser(): void {
    const roleId = this.userRoleAssignmentDraft();
    if (!roleId) return;
    this.userAssignedRoles.update((roles) => roles.includes(roleId) ? roles : [...roles, roleId]);
    this.userRoleAssignmentDraft.set('');
    this.actualiserTablesPermissionsUtilisateur();
    this.enregistrerAccesUtilisateur();
  }

  removeRoleFromUser(roleId: string): void {
    this.userAssignedRoles.update((roles) => roles.filter((item) => item !== roleId));
    if (this.selectedUserRolePermissionsId() === roleId) this.selectedUserRolePermissionsId.set(null);
    this.actualiserTablesPermissionsUtilisateur();
    this.enregistrerAccesUtilisateur();
  }

  private enregistrerAccesUtilisateur(): void {
    const user = this.selectedUserRecord();
    if (!user?.id) return;
    this.api.enregistrerAccesUtilisateurInstitut(user.id, this.userAssignedRoles(), this.userDirectPermissions()).subscribe({
      next: () => this.toast.success('Les accès de l’utilisateur ont été enregistrés.'),
      error: () => this.toast.error('Les accès de l’utilisateur n’ont pas pu être enregistrés.'),
    });
  }

  private actualiserTablesPermissionsUtilisateur(): void {
    this.userDirectPermissionDataSource.data = this.permissionCatalogue();
    const roleId = this.selectedUserRolePermissionsId();
    this.userRolePermissionsDataSource.data = roleId ? this.permissionsForRole(roleId) : [];
  }

  afficherPermissionsRoleUtilisateur(roleId: string): void {
    this.selectedUserRolePermissionsId.set(roleId);
    this.actualiserTablesPermissionsUtilisateur();
  }

  readonly permissionHeriteeParRole = (permission: PermissionDefinition): boolean =>
    this.userAssignedRoles().some((roleId) => this.permissionsForRole(roleId).some((item) => item.code === permission.code));

  selectedUserDirectPermissions(): PermissionDefinition[] {
    return this.permissionCatalogue().filter((permission) => this.userDirectPermissions().includes(permission.code));
  }

  setUserDirectPermissionSelection(selection: PermissionDefinition[]): void {
    this.userDirectPermissions.set(selection
      .filter((permission) => !this.permissionHeriteeParRole(permission))
      .map((permission) => permission.code));
    this.enregistrerAccesUtilisateur();
  }

  roleById(roleId: string): InstituteRole | undefined {
    return this.instituteRoles().find((role) => role.id === roleId);
  }

  permissionsForRole(roleId: string): PermissionDefinition[] {
    const role = this.roleById(roleId);
    return role ? this.permissionCatalogue().filter((permission) => role.permissions.includes(permission.code)) : [];
  }

  openRoleDetail(role: InstituteRole): void {
    this.selectedRole.set(role);
    this.selectRolePermissionSpace('all');
    this.setView('role-detail');
  }

  toggleRolePermission(permissionCode: string): void {
    const role = this.selectedRole();
    if (!role) return;
    const permissions = role.permissions.includes(permissionCode)
      ? role.permissions.filter((code) => code !== permissionCode)
      : [...role.permissions, permissionCode];
    const next = { ...role, permissions };
    this.instituteRoles.update((roles) => roles.map((item) => item.id === role.id ? next : item));
    this.selectedRole.set(next);
  }

  synchronizePermissions(): void {
    this.chargerRolesPermissions();
    this.permissionSyncMessage.set('Catalogue synchronisé maintenant');
  }

  toggleUserCampus(campusId: string): void {
    this.userCampusAccessIds.update((campuses) => campuses.includes(campusId)
      ? campuses.filter((item) => item !== campusId)
      : [...campuses, campusId]);
  }

  toggleUserEstablishment(establishmentId: string): void {
    this.userEstablishmentAccessIds.update((establishments) => establishments.includes(establishmentId)
      ? establishments.filter((item) => item !== establishmentId)
      : [...establishments, establishmentId]);
  }

  enregistrerPerimetreUtilisateur(): void {
    const user = this.selectedUserRecord();
    if (!user?.id || this.userScopeSaving()) return;
    this.userScopeSaving.set(true);
    this.api.enregistrerPerimetreUtilisateurInstitut(user.id, this.userAssignedRoles(), this.userDirectPermissions(), this.userCampusAccessIds(), this.userEstablishmentAccessIds()).subscribe({
      next: (result) => { this.userScopeSaving.set(false); this.toast.success(result.message); },
      error: (error) => { this.userScopeSaving.set(false); this.toast.error(error?.error?.message ?? 'Le périmètre d’accès n’a pas pu être enregistré.'); },
    });
  }

  changerStatutUtilisateur(statut: 'actif' | 'suspendu'): void {
    const user = this.selectedUserRecord();
    if (!user?.id || this.userSecuritySaving()) return;
    this.pendingAccountStatus.set(statut);
    this.accountStatusModalOpen.set(true);
  }

  confirmerChangementStatutUtilisateur(): void {
    const user = this.selectedUserRecord();
    const statut = this.pendingAccountStatus();
    if (!user?.id || !statut || this.userSecuritySaving()) return;
    this.userSecuritySaving.set(true);
    this.api.changerStatutUtilisateurInstitut(user.id, statut).subscribe({
      next: (result) => {
        this.accountStatusModalOpen.set(false);
        this.pendingAccountStatus.set(null);
        this.userSecuritySaving.set(false);
        const status = statut === 'actif' ? 'Actif' : 'Désactivé';
        const misAJour = { ...user, status };
        this.selectedUserRecord.set(misAJour);
        const index = this.userRows.findIndex((row) => row.id === user.id);
        if (index >= 0) this.userRows.splice(index, 1, misAJour);
        this.selectUserCategory(this.userCategory());
        this.toast.success(result.message);
      },
      error: (error) => { this.userSecuritySaving.set(false); this.toast.error(error?.error?.message ?? 'L’état du compte n’a pas pu être modifié.'); },
    });
  }

  reinitialiserMotDePasseUtilisateur(): void {
    const user = this.selectedUserRecord();
    if (!user?.id || this.passwordResetSending()) return;
    this.passwordResetModalOpen.set(true);
  }

  confirmerReinitialisationMotDePasse(): void {
    const user = this.selectedUserRecord();
    if (!user?.id || this.passwordResetSending()) return;
    this.passwordResetSent.set(false);
    this.passwordResetSending.set(true);
    this.api.reinitialiserMotDePasseUtilisateurInstitut(user.id).subscribe({
      next: (result) => {
        this.passwordResetModalOpen.set(false);
        this.passwordResetSending.set(false);
        this.passwordResetSent.set(true);
        this.toast.success(result.message);
      },
      error: (error) => {
        this.passwordResetSending.set(false);
        this.toast.error(error?.error?.message ?? 'Le mot de passe n’a pas pu être réinitialisé.');
      },
    });
  }

  updateTraceSetting(type: string, field: 'actions' | 'authentications', value: boolean): void {
    this.traceSettings.update((settings) => settings.map((setting) => setting.type === type
      ? { ...setting, [field]: value, updatedAt: '28 août 2026 · maintenant' }
      : setting));
  }

  chargerTracabiliteInstitut(page = this.traceInstitutMeta().page): void {
    if (this.traceInstitutLoading()) return;
    this.traceInstitutLoading.set(true);
    this.api.invaliderCache('institut:tracabilite:');
    this.api.tracabiliteInstitut({
      q: this.traceInstitutRecherche(),
      type_utilisateur: this.traceInstitutTypeUtilisateur(),
      module: this.traceInstitutModule(),
      action: this.traceInstitutAction(),
      source: this.traceInstitutSourceFiltre(),
      statut: this.traceInstitutStatut(),
      date_debut: this.traceInstitutDateDebut(),
      date_fin: this.traceInstitutDateFin(),
      page,
      par_page: this.traceInstitutMeta().par_page,
    }).subscribe({
      next: (reponse) => {
        this.tracesInstitut.set(reponse.data);
        this.tracesInstitutSource.data = reponse.data;
        this.traceInstitutMeta.set(reponse.meta);
        this.traceInstitutResume.set(reponse.resume);
        this.traceInstitutFiltres.set(reponse.filtres);
        this.traceInstitutLoading.set(false);
      },
      error: (erreur: HttpErrorResponse) => {
        this.traceInstitutLoading.set(false);
        this.toast.error(erreur.error?.message ?? 'Le journal des activités est indisponible pour le moment.');
      },
    });
  }

  reinitialiserFiltresTracabiliteInstitut(): void {
    this.traceInstitutRecherche.set('');
    this.traceInstitutTypeUtilisateur.set('');
    this.traceInstitutModule.set('');
    this.traceInstitutAction.set('');
    this.traceInstitutSourceFiltre.set('');
    this.traceInstitutStatut.set('');
    this.traceInstitutDateDebut.set('');
    this.traceInstitutDateFin.set('');
    this.chargerTracabiliteInstitut(1);
  }

  pageTracabiliteInstitut(delta: number): void {
    const meta = this.traceInstitutMeta();
    const page = Math.max(1, Math.min(meta.dernier_page, meta.page + delta));
    if (page !== meta.page) this.chargerTracabiliteInstitut(page);
  }

  ouvrirTraceInstitut(trace: TraceInstitut): void {
    this.api.detailTracabiliteInstitut(trace.id, trace.source).subscribe({
      next: ({ data }) => this.traceInstitutDetail.set(data),
      error: () => this.traceInstitutDetail.set(trace),
    });
  }

  formaterDonneesTraceInstitut(valeur: unknown): string {
    if (valeur === null || valeur === undefined) return 'Aucune donnée';
    try { return JSON.stringify(valeur, null, 2); } catch { return String(valeur); }
  }

  selectTeacherEstablishment(establishment: string): void {
    this.selectedTeacherEstablishment.set(establishment);
    this.teacherDataSource.data = establishment === 'all'
      ? this.teacherRows
      : this.teacherRows.filter((teacher) => teacher.establishment === establishment);
  }

  selectStaffCampus(campus: string): void {
    this.selectedStaffCampus.set(campus);
    this.staffDataSource.data = campus === 'all'
      ? this.staffRows
      : this.staffRows.filter((person) => person.campus === campus);
  }

  selectSpaceCampus(campus: string): void {
    this.selectedSpaceCampus.set(campus);
    this.appliquerFiltreSalles();
  }

  shortCampusName(name: string): string {
    return name.replace('Campus ', '');
  }

  staffCampusCount(campus: string): number {
    return this.staffRows.filter((person) => person.campus === campus).length;
  }

  spaceCampusCount(campus: string): number {
    return this.spaceRows().filter((space) => space.campusId === campus).length;
  }

  openSpaceForm(space?: InstituteSpaceRow): void {
    this.editingSpaceId.set(space?.id ?? null);
    const campusId = space?.campusId ?? this.campuses()[0]?.id ?? '';
    this.spaceForm = space
      ? {
          campusId,
          code: space.reference,
          name: space.name,
          type: space.type,
          capacity: this.nombreCapacite(space.capacity),
          description: space.description,
          status: this.codeStatutSalle(space.status),
        }
      : { ...this.emptySpaceForm(), campusId };
    this.spaceError.set(null);
    this.spaceFormOpen.set(true);
  }

  closeSpaceForm(): void {
    this.spaceFormOpen.set(false);
    this.editingSpaceId.set(null);
    this.spaceError.set(null);
  }

  saveSpace(): void {
    if (!this.spaceForm.campusId || !this.spaceForm.name.trim() || !this.spaceForm.type.trim() || this.spaceSaving()) {
      return;
    }
    this.spaceSaving.set(true);
    this.spaceError.set(null);
    const donnees = {
      campus_id: this.spaceForm.campusId,
      code: this.spaceForm.code.trim() || null,
      nom: this.spaceForm.name.trim(),
      type: this.spaceForm.type.trim(),
      capacite: this.spaceForm.capacity,
      description: this.spaceForm.description.trim() || null,
      statut: this.spaceForm.status,
    };
    const requete = this.editingSpaceId()
      ? this.api.mettreAJourSalleInstitut(this.editingSpaceId()!, donnees)
      : this.api.creerSalleInstitut(donnees);
    requete.subscribe({
      next: (resultat) => {
        const salle = this.presenterSalle(resultat.data);
        this.spaceRows.update((items) => {
          const existe = items.some((item) => item.id === salle.id);
          return (existe ? items.map((item) => item.id === salle.id ? salle : item) : [...items, salle])
            .sort((a, b) => `${a.campus}\u0000${a.name}`.localeCompare(`${b.campus}\u0000${b.name}`));
        });
        this.appliquerFiltreSalles();
        this.spaceSaving.set(false);
        this.closeSpaceForm();
        this.chargerEspace();
        this.toast.success(resultat.message);
      },
      error: (erreur) => {
        this.spaceSaving.set(false);
        const message = erreur?.error?.message ?? 'La salle n’a pas pu être enregistrée.';
        this.spaceError.set(message);
        this.toast.error(message);
      },
    });
  }

  deleteSpace(space: InstituteSpaceRow): void {
    if (this.teacherDeletionChecking()) return;
    this.teacherDeletionChecking.set(true);
    this.api.verifierSuppressionSalleInstitut(space.id).subscribe({
      next: (verification) => {
        this.teacherDeletionChecking.set(false);
        this.spaceDeletion.set({
          space,
          etape: verification.suppression_possible ? 'confirmation' : 'blocage',
          utilisations: this.lignesUtilisationsSalle(verification.utilisations),
          seancesAVenir: verification.seances_a_venir,
          enCours: false,
        });
      },
      error: (erreur: HttpErrorResponse) => {
        this.teacherDeletionChecking.set(false);
        this.toast.error(erreur?.error?.message ?? 'Impossible de vérifier si cette salle peut être supprimée.');
      },
    });
  }

  fermerSuppressionSalle(): void {
    if (this.spaceDeletion()?.enCours) return;
    this.spaceDeletion.set(null);
  }

  confirmerSuppressionSalle(): void {
    const etat = this.spaceDeletion();
    if (!etat || etat.etape !== 'confirmation' || etat.enCours) return;
    this.spaceDeletion.set({ ...etat, enCours: true });
    this.api.supprimerSalleInstitut(etat.space.id).subscribe({
      next: (resultat) => {
        this.spaceDeletion.set(null);
        this.spaceRows.update((items) => items.filter((item) => item.id !== etat.space.id));
        this.appliquerFiltreSalles();
        this.chargerEspace();
        this.toast.success(resultat.message);
      },
      error: (erreur: HttpErrorResponse) => {
        if (erreur.status === 409 && Array.isArray(erreur.error?.utilisations)) {
          this.spaceDeletion.set({
            ...etat,
            etape: 'blocage',
            utilisations: this.lignesUtilisationsSalle(erreur.error.utilisations),
            enCours: false,
          });
          return;
        }
        this.spaceDeletion.set({ ...etat, enCours: false });
        this.toast.error(erreur?.error?.message ?? 'La salle n’a pas pu être supprimée.');
      },
    });
  }

  private lignesUtilisationsSalle(utilisations: UtilisationSalleApi[]): string[] {
    const lignes = utilisations.map((ligne) =>
      `${ligne.classe} · ${ligne.jour} ${ligne.heure_debut}–${ligne.heure_fin}${ligne.matiere ? ' · ' + ligne.matiere : ''}`);
    const maximum = 8;
    return lignes.length > maximum
      ? [...lignes.slice(0, maximum), `… et ${lignes.length - maximum} autre(s) créneau(x)`]
      : lignes;
  }

  private appliquerFiltreSalles(): void {
    const campusId = this.selectedSpaceCampus();
    this.spaceDataSource.data = campusId === 'all'
      ? this.spaceRows()
      : this.spaceRows().filter((space) => space.campusId === campusId);
  }

  private emptySpaceForm(): InstituteSpaceForm {
    return {
      campusId: '',
      code: '',
      name: '',
      type: 'Salle de classe',
      capacity: null,
      description: '',
      status: 'disponible',
    };
  }

  private codeStatutSalle(statut: string): InstituteSpaceForm['status'] {
    return statut === 'Indisponible' ? 'indisponible' : statut === 'Maintenance' ? 'maintenance' : 'disponible';
  }

  private nombreCapacite(capacite: string): number | null {
    const valeur = Number(capacite.replace(/\D/g, ''));
    return Number.isFinite(valeur) && valeur > 0 ? valeur : null;
  }

  startStaffForm(record?: InstituteDirectoryRow): void {
    this.staffForm = record ? { ...record, campusIds: record.campusIds ?? [], establishmentIds: record.establishmentIds ?? [] } : this.emptyStaffForm();
    this.selectedStaffRecord.set(null);
    this.staffEditorOpen.set(true);
    if (this.activeView() === 'staff-detail') this.setView('staff');
  }

  saveStaff(): void {
    if (!this.staffForm.firstName?.trim() || !this.staffForm.lastName?.trim() || !this.staffForm.function?.trim() || !this.staffForm.campusIds?.length || !this.staffForm.establishmentIds?.length) return;
    this.enregistrerMembreEquipe(this.staffForm, false);
  }

  private enregistrerMembreEquipe(form: InstituteDirectoryRow, estEnseignant: boolean): void {
    const prenom = form.firstName?.trim() || form.name.trim().split(/\s+/).shift() || '';
    const nom = form.lastName?.trim() || form.name.trim().split(/\s+/).slice(1).join(' ') || prenom;
    const rattachements = (form.establishmentIds ?? []).flatMap((etablissement_id) => (form.campusIds ?? []).map((campus_id) => ({ etablissement_id, campus_id })));
    this.api.enregistrerMembreEquipe({
      id: form.id, est_enseignant: estEnseignant, matricule: form.matricule, prenom, nom,
      sexe: form.gender, date_naissance: form.birthDate, lieu_naissance: form.birthPlace,
      telephone: form.phone, email: form.email, adresse: form.address, fonction: form.function,
      date_embauche: form.hireDate, type_contrat: form.contractType, statut: this.statutApi(form.status),
      contact_urgence_nom: form.emergencyContact, contact_urgence_telephone: form.emergencyPhone,
      specialite: form.subject, diplome: form.diploma, experience_annees: form.experience,
      type_remuneration: form.salaryMode === 'Horaire' ? 'horaire' : 'mensuelle', salaire_mensuel: form.salary,
      montant_heure: form.hourlyRate, rattachements,
    }).subscribe({
      next: () => { this.staffEditorOpen.set(false); this.teacherEditorOpen.set(false); this.chargerEquipe(); this.toast.success('Dossier enregistré.'); },
      error: (error) => this.toast.error(error?.error?.message ?? 'Le dossier n’a pas pu être enregistré.'),
    });
  }

  viewStaff(record: InstituteDirectoryRow): void {
    this.staffEditorOpen.set(false);
    this.selectedStaffRecord.set(record);
    this.staffRecordTab.set('identity');
    this.setView('staff-detail');
  }

  /** Un tuteur ne peut être supprimé que s'il n'est plus responsable d'aucun élève actif. */
  removeGuardian(record: InstituteDirectoryRow): void {
    if (this.teacherDeletionChecking()) return;
    if (!record.id) return;
    this.teacherDeletionChecking.set(true);
    this.api.verifierSuppressionTuteurs([record.id]).subscribe({
      next: (verification) => {
        this.teacherDeletionChecking.set(false);
        this.teacherDeletion.set({
          record,
          type: 'tuteur',
          etape: verification.suppression_possible ? 'confirmation' : 'blocage',
          creneaux: this.lignesEnfantsBloquants(verification.blocages),
          enCours: false,
        });
      },
      error: (error: HttpErrorResponse) => {
        this.teacherDeletionChecking.set(false);
        this.toast.error(error?.error?.message ?? 'Impossible de vérifier si ce tuteur peut être supprimé.');
      },
    });
  }

  private lignesEnfantsBloquants(blocages: BlocageSuppressionTuteurApi[]): string[] {
    return blocages.flatMap((blocage) => blocage.enfants.map((enfant) => `${enfant.nom} · ${enfant.matricule}`));
  }

  /** Le personnel n'a pas d'emploi du temps : la confirmation suffit. */
  removeStaff(record: InstituteDirectoryRow): void {
    if (!record.id) {
      this.toast.error('Ce dossier n’est pas encore enregistré.');
      return;
    }
    this.teacherDeletion.set({ record, type: 'personnel', etape: 'confirmation', creneaux: [], enCours: false });
  }

  saveStaffAssignments(record: InstituteDirectoryRow): void {
    this.saveAssignments(record);
  }

  startTeacherForm(record?: InstituteDirectoryRow): void {
    this.teacherForm = record ? { ...record, campusIds: record.campusIds ?? [], establishmentIds: record.establishmentIds ?? [] } : this.emptyTeacherForm();
    this.selectedTeacherRecord.set(null);
    this.teacherEditorOpen.set(true);
    if (this.activeView() === 'teacher-detail') this.setView('teachers');
  }

  saveTeacher(): void {
    if (!this.teacherForm.firstName?.trim() || !this.teacherForm.lastName?.trim() || !this.teacherForm.subject?.trim() || !this.teacherForm.campusIds?.length || !this.teacherForm.establishmentIds?.length) return;
    this.enregistrerMembreEquipe(this.teacherForm, true);
  }

  viewTeacher(record: InstituteDirectoryRow): void {
    this.teacherEditorOpen.set(false);
    this.selectedTeacherRecord.set(record);
    this.teacherRecordTab.set('identity');
    this.teacherSessions.set(null);
    this.teacherSessionsError.set(null);
    this.teacherSessionFilter.set('toutes');
    this.setView('teacher-detail');
  }

  /**
   * Vérifie d'abord côté serveur que l'enseignant ne tient plus aucun créneau
   * d'emploi du temps dans l'institut, puis ouvre le modal adapté.
   */
  removeTeacher(record: InstituteDirectoryRow): void {
    if (this.teacherDeletionChecking()) return;
    if (!record.id) {
      this.toast.error('Ce dossier enseignant n’est pas encore enregistré.');
      return;
    }
    this.teacherDeletionChecking.set(true);
    this.api.verifierSuppressionEnseignantsInstitut([record.id]).subscribe({
      next: (verification) => {
        this.teacherDeletionChecking.set(false);
        this.teacherDeletion.set({
          record,
          type: 'enseignant',
          etape: verification.suppression_possible ? 'confirmation' : 'blocage',
          creneaux: this.lignesCreneauxBloquants(verification.blocages),
          enCours: false,
        });
      },
      error: (error: HttpErrorResponse) => {
        this.teacherDeletionChecking.set(false);
        this.toast.error(error?.error?.message ?? 'Impossible de vérifier si cet enseignant peut être supprimé.');
      },
    });
  }

  fermerSuppressionEnseignant(): void {
    if (this.teacherDeletion()?.enCours) return;
    this.teacherDeletion.set(null);
  }

  confirmerSuppressionEnseignant(): void {
    const etat = this.teacherDeletion();
    if (!etat || etat.etape !== 'confirmation' || etat.enCours || !etat.record.id) return;
    this.teacherDeletion.set({ ...etat, enCours: true });
    const requete = etat.type === 'personnel'
      ? this.api.supprimerPersonnelsInstitut([etat.record.id])
      : etat.type === 'tuteur'
        ? this.api.supprimerTuteurs([etat.record.id])
        : this.api.supprimerEnseignantsInstitut([etat.record.id]);
    requete.subscribe({
      next: (resultat) => {
        this.teacherDeletion.set(null);
        if (etat.type === 'enseignant' && this.selectedTeacherRecord()?.id === etat.record.id) {
          this.selectedTeacherRecord.set(null);
          this.setView('teachers');
        }
        if (etat.type === 'personnel' && this.selectedStaffRecord()?.id === etat.record.id) {
          this.selectedStaffRecord.set(null);
          this.setView('staff');
        }
        if (etat.type === 'tuteur') {
          if (this.selectedGuardian()?.id === etat.record.id) this.setView('guardians');
          this.chargerTuteurs(true);
        }
        this.chargerEquipe();
        this.chargerUtilisateurs();
        this.toast.success(resultat.message);
      },
      error: (error: HttpErrorResponse) => {
        // L'emploi du temps a pu changer entre la vérification et la confirmation.
        if (error.status === 409 && Array.isArray(error.error?.blocages)) {
          this.teacherDeletion.set({
            ...etat,
            etape: 'blocage',
            creneaux: etat.type === 'tuteur'
              ? this.lignesEnfantsBloquants(error.error.blocages)
              : this.lignesCreneauxBloquants(error.error.blocages),
            enCours: false,
          });
          return;
        }
        this.teacherDeletion.set({ ...etat, enCours: false });
        this.toast.error(error?.error?.message ?? (etat.type === 'personnel'
          ? 'La suppression du membre du personnel a échoué.'
          : etat.type === 'tuteur'
            ? 'La suppression du tuteur a échoué.'
            : 'La suppression de l’enseignant a échoué.'));
      },
    });
  }

  private lignesCreneauxBloquants(blocages: BlocageSuppressionEnseignantApi[]): string[] {
    const lignes = blocages.flatMap((blocage) => blocage.creneaux.map((creneau) => {
      const lieu = [creneau.etablissement, creneau.campus].filter(Boolean).join(' · ');
      const matiere = creneau.matiere ? ` · ${creneau.matiere}` : '';
      return `${lieu ? lieu + ' — ' : ''}${creneau.classe} · ${creneau.jour} ${creneau.heure_debut}–${creneau.heure_fin}${matiere}`;
    }));
    const maximum = 8;
    return lignes.length > maximum
      ? [...lignes.slice(0, maximum), `… et ${lignes.length - maximum} autre(s) créneau(x)`]
      : lignes;
  }

  saveTeacherAssignments(record: InstituteDirectoryRow): void {
    this.saveAssignments(record);
  }

  private saveAssignments(record: InstituteDirectoryRow): void {
    if (!record.id || !record.campusIds?.length || !record.establishmentIds?.length) return;
    const rattachements = record.establishmentIds.flatMap((etablissement_id) =>
      (record.campusIds ?? []).map((campus_id) => ({ etablissement_id, campus_id })));
    this.api.enregistrerRattachementsEquipe(record.id, rattachements).subscribe({
      next: () => { this.chargerEquipe(); this.toast.success('Les rattachements ont été enregistrés.'); },
      error: (error) => this.toast.error(error?.error?.message ?? 'Les rattachements n’ont pas pu être enregistrés.'),
    });
  }

  setStaffRecordTab(tab: StaffRecordTab): void {
    this.staffRecordTab.set(tab);
  }

  setTeacherRecordTab(tab: TeacherRecordTab): void {
    this.teacherRecordTab.set(tab);
    if (tab === 'sessions') this.chargerSeancesEnseignant();
  }

  chargerSeancesEnseignant(forcer = false): void {
    const personnelId = this.selectedTeacherRecord()?.id;
    if (!personnelId) return;
    if (!forcer && this.teacherSessions() && this.seancesEnseignantDemande === personnelId) return;
    this.seancesEnseignantDemande = personnelId;
    this.teacherSessionsLoading.set(true);
    this.teacherSessionsError.set(null);
    this.api.seancesEnseignantInstitut(personnelId).subscribe({
      next: ({ data }) => {
        // Ignore la réponse si un autre dossier a été ouvert entre-temps.
        if (this.seancesEnseignantDemande !== personnelId) return;
        this.teacherSessions.set(data);
        this.teacherSessionsLoading.set(false);
      },
      error: (erreur: HttpErrorResponse) => {
        if (this.seancesEnseignantDemande !== personnelId) return;
        this.teacherSessionsLoading.set(false);
        this.teacherSessionsError.set(erreur?.error?.message ?? 'Les séances de cet enseignant n’ont pas pu être chargées.');
      },
    });
  }

  compterSeancesEnseignant(filtre: FiltreSeancesEnseignant): number {
    return compterSeances(this.teacherSessions()?.seances ?? [], filtre);
  }

  /** Ouvre le détail de la séance dans la vue Séances de l'espace de son cycle. */
  ouvrirSeanceEnseignant(seance: SeanceEnseignantApi): void {
    const chemin = this.primaryWorkspace.cheminSeance(seance.type_etablissement, seance.campus_id, seance.classe_id, seance.id);
    if (!chemin) {
      this.toast.error('Le détail de cette séance n’est pas disponible pour ce cycle.');
      return;
    }
    void this.router.navigateByUrl(chemin);
  }

  private emptyStaffForm(): InstituteDirectoryRow {
    return { matricule: '', name: '', firstName: '', lastName: '', email: '', phone: '', function: '', campus: '', status: 'Actif', salaryMode: 'Mensuel', campusIds: [], establishmentIds: [] };
  }

  private emptyTeacherForm(): InstituteDirectoryRow {
    return { matricule: '', name: '', firstName: '', lastName: '', email: '', phone: '', establishment: '', subject: '', campus: '', status: 'Actif', salaryMode: 'Mensuel', campusIds: [], establishmentIds: [] };
  }

  private statutApi(statut: string): 'actif' | 'conge' | 'suspendu' {
    return statut === 'En congé' ? 'conge' : statut === 'Suspendu' ? 'suspendu' : 'actif';
  }

  directoryTitle(): string {
    switch (this.activeView()) {
      case 'staff': return 'Personnel institut';
      case 'teachers': return 'Enseignants';
      case 'guardians': return 'Tuteurs';
      default: return 'Utilisateurs & accès';
    }
  }

  directoryDescription(): string {
    switch (this.activeView()) {
      case 'staff': return 'Retrouvez le personnel administratif et technique rattaché à l’institut ou à un campus.';
      case 'teachers': return 'Consultez les enseignants de l’institut avant leurs affectations dans les établissements.';
      case 'guardians': return 'Consultez les responsables légaux et les enfants qui leur sont rattachés dans l’institut.';
      default: return 'Définissez les rôles et le périmètre d’accès de chaque utilisateur de l’institut.';
    }
  }

  directoryAddLabel(): string {
    switch (this.activeView()) {
      case 'staff': return 'Ajouter un personnel';
      case 'teachers': return 'Ajouter un enseignant';
      case 'guardians': return '';
      default: return 'Nouvel utilisateur';
    }
  }

  openDirectoryForm(): void {
    if (this.activeView() === 'users') this.openUserAccountCreation();
    if (this.activeView() === 'staff') this.startStaffForm();
    if (this.activeView() === 'teachers') this.startTeacherForm();
  }

  refreshDirectory(): void {
    if (this.activeView() === 'guardians') {
      this.chargerTuteurs(true);
      return;
    }
    this.chargerUtilisateurs();
  }

  userCategoryCount(category: 'all' | 'teachers' | 'staff' | 'guardians' | 'learners'): number {
    const type = category === 'teachers' ? 'Enseignant' : category === 'staff' ? 'Personnel' : category === 'guardians' ? 'Tuteur' : category === 'learners' ? 'Élève' : null;
    return type ? this.userRows.filter((user) => user.type === type).length : this.userRows.length;
  }

  breadcrumbActive(): string {
    const labels: Record<InstituteView, string> = {
      overview: 'Tableau de bord',
      establishments: 'Cycles',
      campuses: 'Campus',
      pointages: 'Pointages',
      'mon-pointage': 'Mon pointage',
      'student-transfers': 'Transferts d’élèves',
      admissions: 'Admissions',
      users: 'Utilisateurs & accès',
      'user-detail': 'Dossier utilisateur',
      staff: 'Personnel institut',
      'staff-detail': 'Dossier personnel',
      teachers: 'Enseignants',
      'teacher-detail': 'Dossier enseignant',
      guardians: 'Tuteurs',
      'guardian-detail': 'Dossier tuteur',
      spaces: 'Salles & espaces',
      'activity-log': 'Traçabilité',
      roles: 'Rôles & permissions',
      'role-detail': 'Détail du rôle',
      assets: 'Patrimoine',
      subscription: 'Souscription',
      'subscription-invoices': 'Factures',
      settings: 'Paramètres',
    };
    return labels[this.activeView()];
  }

  ouvrirFonctionnalites(type: SubscriptionType): void {
    if (!type.enabled) return;
    this.selectedSubscriptionType.set(type);
    this.rafraichirTableFonctionnalites();
  }

  ouvrirPremierTypeActif(): void {
    const type = this.subscriptionTypes().find((item) => item.enabled);
    if (type) this.ouvrirFonctionnalites(type);
  }

  basculerFonctionnalite(fonctionnaliteId: string): void {
    const type = this.selectedSubscriptionType();
    if (!type) return;
    this.subscriptionError.set(null);
    this.subscriptionSuccess.set(null);
    this.subscriptionTypes.update((types) => types.map((item) => item.typeId !== type.typeId ? item : {
      ...item,
      functionalities: item.functionalities.map((fonctionnalite) => fonctionnalite.id === fonctionnaliteId
        ? { ...fonctionnalite, selectionnee: !fonctionnalite.selectionnee }
        : fonctionnalite),
    }));
    this.selectedSubscriptionType.set(this.subscriptionTypes().find((item) => item.typeId === type.typeId) ?? null);
    this.rafraichirTableFonctionnalites();
    this.selectedPackageVersionId.set(null);
    this.subscriptionMode.set('custom');
  }

  selectionnerToutesFonctionnalites(type: SubscriptionType, selectionnee: boolean): void {
    this.subscriptionError.set(null);
    this.subscriptionSuccess.set(null);
    this.subscriptionTypes.update((types) => types.map((item) => item.typeId !== type.typeId ? item : {
      ...item,
      functionalities: item.functionalities.map((fonctionnalite) => ({ ...fonctionnalite, selectionnee })),
    }));
    this.selectedSubscriptionType.set(
      this.subscriptionTypes().find((item) => item.typeId === type.typeId) ?? null,
    );
    this.rafraichirTableFonctionnalites();
    this.selectedPackageVersionId.set(null);
    this.subscriptionMode.set('custom');
  }

  fonctionnalitesSelectionneesDuType(type: SubscriptionType): FonctionnaliteSouscription[] {
    return type.functionalities.filter((fonctionnalite) => fonctionnalite.selectionnee);
  }

  choisirPackage(packageSouscription: PackageSouscription): void {
    this.subscriptionError.set(null);
    this.subscriptionSuccess.set(null);
    const fonctionnalites = new Set(packageSouscription.fonctionnalites_types_ids);
    this.subscriptionTypes.update((types) => types.map((type) => ({
      ...type,
      functionalities: type.functionalities.map((fonctionnalite) => ({
        ...fonctionnalite,
        selectionnee: fonctionnalites.has(fonctionnalite.id),
      })),
    })));
    this.selectedPackageVersionId.set(packageSouscription.version_id);
    this.subscriptionMode.set('package');
    this.subscriptionDurationDays.set(packageSouscription.duree_jours);
    this.selectedSubscriptionType.set(this.subscriptionTypes().find((type) => packageSouscription.type_etablissement_ids.includes(type.typeId)) ?? null);
    this.rafraichirTableFonctionnalites();
  }

  afficherPackages(): void {
    this.subscriptionError.set(null);
    this.subscriptionSuccess.set(null);
    this.subscriptionMode.set('package');
  }

  choisirOffreSurMesure(): void {
    this.subscriptionError.set(null);
    this.subscriptionSuccess.set(null);
    this.subscriptionMode.set('custom');
    this.selectedPackageVersionId.set(null);
    this.selectedSubscriptionType.set(
      this.subscriptionTypes().find((type) => type.enabled && type.functionalities.length > 0) ?? null,
    );
    this.rafraichirTableFonctionnalites();
  }

  synchroniserSelectionFonctionnalites(selection: FonctionnaliteSouscription[]): void {
    const type = this.selectedSubscriptionType();
    if (!type) return;

    const fonctionnalitesSelectionnees = new Set(selection.map((fonctionnalite) => fonctionnalite.id));
    this.subscriptionError.set(null);
    this.subscriptionSuccess.set(null);
    this.subscriptionTypes.update((types) => types.map((item) => item.typeId !== type.typeId ? item : {
      ...item,
      functionalities: item.functionalities.map((fonctionnalite) => ({
        ...fonctionnalite,
        selectionnee: fonctionnalitesSelectionnees.has(fonctionnalite.id),
      })),
    }));
    this.selectedSubscriptionType.set(this.subscriptionTypes().find((item) => item.typeId === type.typeId) ?? null);
    this.selectedPackageVersionId.set(null);
    this.subscriptionMode.set('custom');
    this.rafraichirTableFonctionnalites();
  }

  private rafraichirTableFonctionnalites(): void {
    this.subscriptionFeatureDataSource.data = this.selectedSubscriptionType()?.functionalities ?? [];
  }

  fonctionnalitesDuPackage(packageSouscription: PackageSouscription): string[] {
    const fonctionnalitesIds = new Set(packageSouscription.fonctionnalites_types_ids);
    return [...new Set(this.subscriptionTypes()
      .flatMap((type) => type.functionalities)
      .filter((feature) => fonctionnalitesIds.has(feature.id))
      .map((feature) => feature.libelle))];
  }

  nombreFonctionnalitesSelectionnees(type: SubscriptionType): number {
    return type.functionalities.filter((feature) => feature.selectionnee).length;
  }

  enregistrerSouscription(): void {
    if (this.subscriptionSaving()) return;
    this.subscriptionSaving.set(true);
    this.subscriptionError.set(null);
    this.subscriptionSuccess.set(null);
    if (this.subscriptionMode() === 'package' && !this.selectedPackageVersionId()) {
      this.subscriptionError.set('Choisissez un package avant de valider votre souscription.');
      this.subscriptionSaving.set(false);
      return;
    }
    const selection = this.subscriptionTypes()
      .flatMap((type) => type.functionalities)
      .filter((fonctionnalite) => fonctionnalite.selectionnee)
      .map((fonctionnalite) => fonctionnalite.id);

    if (!selection.length) {
      this.subscriptionError.set('Sélectionnez au moins une fonctionnalité commercialisée avant de valider.');
      this.subscriptionSaving.set(false);
      return;
    }

    const versionForfaitId = this.subscriptionMode() === 'package' ? this.selectedPackageVersionId() : null;
    this.api.enregistrerSouscriptionInstitut(selection, this.subscriptionDurationDays(), versionForfaitId).subscribe({
      next: (souscription) => {
          const types = souscription.types.map((item) => this.presenterSouscription(item));
          this.subscriptionTypes.set(types);
          this.subscriptionPackages.set(souscription.packages ?? []);
          this.subscriptionStatus.set(souscription.statut);
          this.subscriptionDaysRemaining.set(souscription.jours_restants ?? null);
          this.selectedPackageVersionId.set(souscription.version_forfait_id ?? null);
          this.subscriptionMode.set(souscription.version_forfait_id ? 'package' : 'custom');
          const selected = this.selectedSubscriptionType();
          this.selectedSubscriptionType.set(
            types.find((item) => item.typeId === selected?.typeId && item.enabled && item.functionalities.length > 0)
              ?? types.find((item) => item.enabled && item.functionalities.length > 0)
              ?? null,
          );
          this.workspace.configureSubscriptionAccess(souscription.validee, souscription.fonctionnalites_actives);
          this.subscriptionSuccess.set('Votre souscription est active. La facture sera générée à son échéance ou si vous l’interrompez.');
          this.subscriptionSaving.set(false);
      },
      error: (response: unknown) => {
        this.subscriptionError.set(this.subscriptionErrorMessage(response, 'La sauvegarde de votre souscription a échoué.'));
        this.subscriptionSaving.set(false);
      },
    });
  }

  interrompreSouscription(): void {
    if (this.subscriptionSaving() || this.subscriptionStatus() !== 'actif') return;
    this.subscriptionInterruptModalOpen.set(true);
  }

  confirmerInterruptionSouscription(): void {
    if (this.subscriptionSaving() || this.subscriptionStatus() !== 'actif') return;
    this.subscriptionSaving.set(true);
    this.subscriptionError.set(null);
    this.api.interrompreSouscriptionInstitut().subscribe({
      next: (souscription) => {
        this.subscriptionInterruptModalOpen.set(false);
        this.subscriptionStatus.set(souscription.statut);
        this.subscriptionDaysRemaining.set(null);
        this.workspace.configureSubscriptionAccess(false, []);
        this.subscriptionSuccess.set((souscription as SouscriptionInstitut & { message?: string }).message ?? 'Souscription interrompue.');
        this.subscriptionSaving.set(false);
        this.chargerSouscription();
      },
      error: (response: unknown) => {
        this.subscriptionError.set(this.subscriptionErrorMessage(response, 'La souscription n’a pas pu être interrompue.'));
        this.subscriptionSaving.set(false);
      },
    });
  }

  hasActiveFeature(code: string): boolean {
    return this.workspace.hasFeature(code);
  }

  subscriptionApproachingExpiration(): boolean {
    const jours = this.subscriptionDaysRemaining();
    return this.subscriptionStatus() === 'actif' && jours !== null && jours <= 5;
  }

  private subscriptionErrorMessage(response: unknown, fallback: string): string {
    return (response as { error?: { message?: string } })?.error?.message ?? fallback;
  }

  formatPrice(value: number): string {
    return `${new Intl.NumberFormat('fr-FR').format(value)} F`;
  }
}
