import { Component,
  ElementRef,
  OnInit,
  AfterViewInit,
  inject,
  input,
  output,
  viewChild, ChangeDetectionStrategy, effect } from '@angular/core';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { SelectionModel } from '@angular/cdk/collections';
import { MatOptionModule, MatRippleModule } from '@angular/material/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { rowsAnimation, TableExportUtil } from '@shared';
import { formatDate, DatePipe, CommonModule, NgClass } from '@angular/common';
import { ReactiveFormsModule, FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { FeatherIconsComponent } from '@shared/components/feather-icons/feather-icons.component';
import { TableShowHideColumnComponent } from '@shared/components/table-show-hide-column/table-show-hide-column.component';

export interface ColumnDefinition {
  def: string;
  label: string;
  type:
    | 'text'
    | 'number'
    | 'date'
    | 'dateCard'
    | 'time'
    | 'phone'
    | 'email'
    | 'address'
    | 'check'
    | 'actionBtn'
    | 'status'
    | 'attendance'
    | 'evaluationParticipation'
    | 'evaluationScore'
    | 'evaluationComment'
    | 'evaluationFile'
    | 'evaluationDownload'
    | 'nameWithImage'
    | 'team'
    | 'progress'
    | 'progressBar'
    | 'priority'
    | 'custom'
    | 'file'
    | 'button';
  visible?: boolean;
  sortable?: boolean;
  tooltip?: boolean;
  statusBadgeMap?: { [key: string]: string }; // For status column: maps status value to badge class
  /** Format du pipe date pour les colonnes de type date (défaut : MM/dd/yyyy). */
  dateFormat?: string;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-master-table',
  templateUrl: './master-table.component.html',
  styleUrls: ['./master-table.component.scss'],
  animations: [rowsAnimation],
  imports: [
    FeatherIconsComponent,
    CommonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    ReactiveFormsModule,
    FormsModule,
    MatOptionModule,
    MatCheckboxModule,
    MatTableModule,
    MatSortModule,
    NgClass,
    MatRippleModule,
    MatProgressSpinnerModule,
    MatProgressBarModule,
    MatMenuModule,
    MatPaginatorModule,
    DatePipe,
    TableShowHideColumnComponent,
  ],
  standalone: true,
})
export class MasterTableComponent implements OnInit, AfterViewInit {
  private snackBar = inject(MatSnackBar);

  // Inputs
  readonly title = input<string>('Table');
  readonly columnDefinitions = input<ColumnDefinition[]>([]);
  readonly dataSource = input.required<MatTableDataSource<any>>();
  readonly isLoading = input<boolean>(false);
  readonly showCheckbox = input<boolean>(true);
  readonly showAdd = input<boolean>(true);
  readonly showEdit = input<boolean>(true);
  readonly showDelete = input<boolean>(true);
  readonly showDetails = input<boolean>(false);
  /** Infobulle du bouton de détail (par défaut, un dossier). */
  readonly detailsTooltip = input<string>('Voir le dossier');
  readonly showView = input<boolean>(false);
  readonly showSchedule = input<boolean>(false);
  readonly showStatusToggle = input<boolean>(false);
  readonly showRefresh = input<boolean>(true);
  readonly showExport = input<boolean>(true);
  readonly showContextMenu = input<boolean>(true);
  readonly showBulkDelete = input<boolean>(true);
  readonly exportFileName = input<string>('export');
  readonly enableRowClick = input<boolean>(true);
  readonly disableRowClickToEdit = input<boolean>(false);
  readonly pageSize = input<number>(10);
  readonly pageSizeOptions = input<number[]>([5, 10, 25, 100]);
  readonly selectedRows = input<any[]>([]);
  readonly isRowSelectionDisabled = input<(row: any) => boolean>(() => false);
  readonly attendanceReadonly = input<boolean>(false);

  // Outputs
  readonly add = output<void>();
  readonly edit = output<any>();
  readonly delete = output<any>();
  readonly details = output<any>();
  readonly view = output<any>();
  readonly schedule = output<any>();
  readonly statusToggle = output<any>();
  readonly attendanceChange = output<{ row: any; status: 'P' | 'A' | 'R' }>();
  readonly attendanceNoteChange = output<{ row: any; note: string }>();
  readonly evaluationParticipationChange = output<{ row: any; participated: boolean }>();
  readonly evaluationScoreChange = output<{ row: any; score: number | null }>();
  readonly evaluationCommentChange = output<{ row: any; comment: string }>();
  readonly evaluationFileChange = output<{ row: any; file: File }>();
  readonly evaluationDownload = output<any>();

  onEvaluationFileChange(event: Event, row: any): void {
    const fichier = (event.target as HTMLInputElement).files?.[0];
    if (fichier) this.evaluationFileChange.emit({ row, file: fichier });
    (event.target as HTMLInputElement).value = '';
  }
  readonly refresh = output<void>();
  readonly bulkDelete = output<any[]>();
  readonly rowClick = output<any>();
  readonly selectionChange = output<any[]>();

  // Component properties
  selection = new SelectionModel<any>(true, []);
  contextMenuPosition = { x: '0px', y: '0px' };

  readonly paginator = viewChild.required(MatPaginator);
  readonly sort = viewChild.required(MatSort);
  readonly filter = viewChild.required<ElementRef>('filter');
  readonly contextMenu = viewChild(MatMenuTrigger);

  constructor() {
    effect(() => {
      const selectedRows = this.selectedRows();
      this.selection.clear();
      if (selectedRows.length) this.selection.select(...selectedRows);
    });
  }

  ngOnInit() {
    // Initialize table
    if (this.dataSource()) {
      setTimeout(() => {
        this.refreshTable();
      });
    }
  }

  ngAfterViewInit() {
    const dataSource = this.dataSource();
    if (dataSource) {
      dataSource.paginator = this.paginator();
      dataSource.sort = this.sort();
    }
  }

  getDisplayedColumns(): string[] {
    return this.columnDefinitions()
      .filter((cd) => cd.visible !== false && (cd.def !== 'select' || this.showCheckbox()))
      .map((cd) => cd.def);
  }

  private refreshTable() {
    const dataSource = this.dataSource();
    const paginator = this.paginator();
    if (paginator) {
      paginator.pageIndex = 0;
      dataSource.paginator = paginator;
    }
    const sort = this.sort();
    if (sort) {
      dataSource.sort = sort;
    }
  }

  applyFilter(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value
      .trim()
      .toLowerCase();
    this.dataSource().filter = filterValue;
  }

  onAdd() {
    this.add.emit();
  }

  onEdit(row: any) {
    this.edit.emit(row);
  }

  onDelete(event: Event, row: any) {
    event.preventDefault();
    event.stopPropagation();
    this.delete.emit(row);
  }

  onDetails(row: any) {
    this.details.emit(row);
  }

  onView(row: any) {
    this.view.emit(row);
  }

  onSchedule(row: any) {
    this.schedule.emit(row);
  }

  onStatusToggle(row: any) {
    this.statusToggle.emit(row);
  }

  onRefresh() {
    this.refresh.emit();
  }

  onRowClick(row: any) {
    if (this.enableRowClick()) {
      this.rowClick.emit(row);
      // Also emit edit event for backward compatibility, unless disabled
      if (!this.disableRowClickToEdit()) {
        this.edit.emit(row);
      }
    }
  }

  async exportExcel() {
    const visibleColumns = this.columnDefinitions().filter(
      (col) =>
        col.visible !== false &&
        col.type !== 'check' &&
        col.type !== 'actionBtn',
    );

    const exportData = this.dataSource().filteredData.map((row) => {
      const exportRow: any = {};
      visibleColumns.forEach((col) => {
        let value = row[col.def];

        // Format dates
        if (col.type === 'date' && value) {
          value = formatDate(new Date(value), 'yyyy-MM-dd', 'en');
        }

        exportRow[col.label] = value || '';
      });
      return exportRow;
    });

    await TableExportUtil.exportToExcel(exportData, this.exportFileName());
  }

  isAllSelected() {
    const rows = this.dataSource().filteredData.filter((row) => !this.isRowSelectionDisabled()(row));
    return rows.length > 0 && rows.every((row) => this.selection.isSelected(row));
  }

  masterToggle() {
    if (this.isAllSelected()) {
      this.dataSource().filteredData
        .filter((row) => !this.isRowSelectionDisabled()(row))
        .forEach((row) => this.selection.deselect(row));
    } else {
      this.dataSource().filteredData.filter((row) => !this.isRowSelectionDisabled()(row)).forEach((row) => this.selection.select(row));
    }
    this.selectionChange.emit([...this.selection.selected]);
  }

  toggleSelection(row: any): void {
    if (this.isRowSelectionDisabled()(row)) return;
    this.selection.toggle(row);
    this.selectionChange.emit([...this.selection.selected]);
  }

  removeSelectedRows() {
    const selectedRows = this.selection.selected;
    this.bulkDelete.emit(selectedRows);
    this.selection.clear();
    this.selectionChange.emit([]);
  }

  onContextMenu(event: MouseEvent, item: any) {
    if (!this.showContextMenu()) return;

    event.preventDefault();
    this.contextMenuPosition = {
      x: `${event.clientX}px`,
      y: `${event.clientY}px`,
    };
    const contextMenu = this.contextMenu();
    if (contextMenu) {
      contextMenu.menuData = { item };
      contextMenu.menu?.focusFirstItem('mouse');
      contextMenu.openMenu();
    }
  }

  // Helper method to get status badge class with case-insensitive matching
  getStatusBadgeClass(
    statusValue: string,
    statusBadgeMap?: { [key: string]: string },
  ): string | null {
    if (!statusBadgeMap || !statusValue) {
      return null;
    }

    // Try exact match first
    if (statusBadgeMap[statusValue]) {
      return statusBadgeMap[statusValue];
    }

    // Try case-insensitive match
    const lowerStatusValue = statusValue.toLowerCase();
    const matchingKey = Object.keys(statusBadgeMap).find(
      (key) => key.toLowerCase() === lowerStatusValue,
    );

    return matchingKey ? statusBadgeMap[matchingKey] : null;
  }

  downloadFile(fileUrl: string, columnName: string) {
    // Show notification
    this.snackBar.open(`${columnName} downloaded successfully!`, 'Close', {
      duration: 3000,
      horizontalPosition: 'center',
      verticalPosition: 'top',
    });

    // In a real application, you would implement the actual file download logic here
    // For example:
    // window.open(fileUrl, '_blank');
    // Or use a more sophisticated download approach

    
  }

  getProgressBarColor(value: number): string {
    if (value < 50) {
      return 'warn';
    } else if (value >= 50 && value <= 70) {
      return 'accent';
    } else {
      return 'primary';
    }
  }
}
