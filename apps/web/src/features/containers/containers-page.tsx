import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table'
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpCircle,
  RefreshCw,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  Layers,
  MoreHorizontal,
  Play,
  RotateCw,
  ScrollText,
  Search,
  Square,
  SquareTerminal,
  Telescope,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { ImageUpdate, StackSummary } from '@stacky/shared'
import { releaseLink } from '@/features/updates/release-link'
import { TagChip } from '@/features/updates/tag-chip'
import { CheckedAt, UpdateAvailableIcon, UpdateBadge } from '@/features/updates/update-badge'
import { UpdateAllDialog, type UpdateAllMode } from '@/features/updates/update-all-dialog'
import { UpdateDialog, type UpdateTarget } from '@/features/updates/update-dialog'
import { checkForUpdates, isActionable, useUpdates } from '@/hooks/use-updates'
import { checkImageNow } from '@/features/updates/check-image'
import { formatRelative } from '@/lib/format'
import { AppIcon, RegistryIcon, registryLabel } from '@/components/icons'
import { ServiceStateBadge, StackStatusBadge } from '@/components/status'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { ViewToggle } from '@/components/view-toggle'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { runServiceAction } from '@/features/operations/actions'
import { useStacks } from '@/hooks/use-stacks'
import { useDockerHost } from '@/hooks/use-system'
import { useViewMode, type ViewMode } from '@/hooks/use-view-mode'
import { cn } from '@/lib/utils'
import {
  buildRows,
  matchesStatus,
  planUpdates,
  portUrl,
  stackHasUpdate,
  type ContainerRow,
  type StatusFilter,
} from './rows'
import { openFromClick, serviceSheetStore } from './service-sheet-store'

export interface ContainersSearch {
  q?: string
  stack?: string
  status?: StatusFilter
  group?: boolean
  size?: number
  page?: number
  sort?: string
  view?: ViewMode
}

const PAGE_SIZES = [10, 25, 50, 0]

/** Columns dropped on laptops/tablets so the table fits without sideways scrolling. */
const NARROW_HIDDEN = 'hidden xl:table-cell'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    className?: string
  }
}

const sheetTarget = (row: ContainerRow) => ({
  stack: row.stack,
  managed: row.managed,
  service: row.service,
  containerId: row.id,
})

function serviceAction(row: ContainerRow, action: 'start' | 'stop' | 'restart') {
  runServiceAction(row.stack, row.service, action).catch((err: Error) =>
    toast.error(err.message, { description: (err as { hint?: string }).hint }),
  )
}

type OpenUpdate = (row: ContainerRow, update: ImageUpdate) => void

function makeColumns(
  byRef: Map<string, ImageUpdate>,
  openUpdate: OpenUpdate,
): ColumnDef<ContainerRow>[] {
  return [
    {
      id: 'status',
      accessorKey: 'state',
      header: 'Status',
      cell: ({ row }) => <ServiceStateBadge state={row.original.state} />,
      sortingFn: (a, b) => a.original.state.localeCompare(b.original.state),
    },
    {
      id: 'container',
      accessorKey: 'name',
      header: 'Container',
      cell: ({ row }) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <AppIcon icon={row.original.icon} name={row.original.service} />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                className="min-w-0 truncate text-left font-medium hover:underline"
                onClick={() => serviceSheetStore.open(sheetTarget(row.original))}
                title={`Show the compose definition of ${row.original.name}`}
              >
                {row.original.name}
              </button>
              {isActionable(byRef.get(row.original.image)) && <UpdateAvailableIcon />}
            </div>
            <div className="text-muted-foreground truncate text-xs">
              {row.original.service}
              {row.original.number > 1 ? ` #${row.original.number}` : ''}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'stack',
      accessorKey: 'stack',
      header: 'Stack',
      cell: ({ row }) =>
        row.original.managed ? (
          <Link
            to="/stacks/$name"
            params={{ name: row.original.stack }}
            className="bg-accent text-accent-foreground hover:bg-accent/70 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium"
          >
            <Layers className="size-3" />
            {row.original.stack}
          </Link>
        ) : (
          <span
            className="text-muted-foreground inline-flex items-center gap-1 rounded-md border border-dashed px-2 py-0.5 text-xs"
            title="Compose project outside the stacks directory"
          >
            {row.original.stack}
            <span className="text-[10px] uppercase">external</span>
          </span>
        ),
    },
    {
      id: 'registry',
      accessorKey: 'registry',
      header: 'Registry',
      meta: { className: NARROW_HIDDEN },
      cell: ({ row }) => (
        <span className="inline-flex items-center gap-1.5 text-sm" title={row.original.registry}>
          <RegistryIcon registry={row.original.registry} />
          {registryLabel(row.original.registry)}
        </span>
      ),
    },
    {
      id: 'image',
      accessorKey: 'repository',
      header: 'Image',
      meta: { className: NARROW_HIDDEN },
      cell: ({ row }) => (
        <span className="text-muted-foreground font-mono text-xs" title={row.original.image}>
          {row.original.repository.replace(/^library\//, '')}
        </span>
      ),
    },
    {
      id: 'version',
      accessorKey: 'tag',
      header: 'Version',
      cell: ({ row }) => (
        <TagChip
          tag={row.original.tag}
          href={releaseLink(
            row.original.image,
            row.original.linkTemplate,
            byRef.get(row.original.image),
          )}
          className="bg-muted rounded-md px-2 py-0.5 font-mono text-xs"
        />
      ),
    },
    {
      id: 'update',
      header: 'Update',
      accessorFn: (r) => (isActionable(byRef.get(r.image)) ? 1 : 0),
      cell: ({ row }) => {
        const update = byRef.get(row.original.image)
        return (
          <div className="flex flex-col items-start gap-0.5">
            <UpdateBadge
              update={update}
              onClick={() => update && openUpdate(row.original, update)}
            />
            <CheckedAt update={update} />
          </div>
        )
      },
    },
    {
      id: 'ports',
      header: 'Ports',
      enableSorting: false,
      cell: ({ row }) => <Ports row={row.original} />,
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      cell: ({ row }) => <RowActions row={row.original} />,
    },
  ]
}

const COLUMN_COUNT = 10

function Ports({ row }: { row: ContainerRow }) {
  const dockerHost = useDockerHost()
  const published = row.ports.filter((p) => p.hostPort)
  if (published.length === 0) return <span className="text-muted-foreground text-xs">—</span>
  return (
    <div className="flex flex-wrap gap-1">
      {published.slice(0, 3).map((p) => (
        <a
          key={`${p.hostPort}/${p.protocol}`}
          href={portUrl(p, dockerHost)}
          target="_blank"
          rel="noreferrer"
          className="hover:bg-accent inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[11px]"
          title={`${p.hostPort} → ${p.containerPort}/${p.protocol}`}
        >
          {p.hostPort}
          <ExternalLink className="size-2.5" />
        </a>
      ))}
      {published.length > 3 && (
        <span className="text-muted-foreground text-xs">+{published.length - 3}</span>
      )}
    </div>
  )
}

function RowActions({ row }: { row: ContainerRow }) {
  const navigate = useNavigate()
  const { byRef } = useUpdates()
  const checkedAt = byRef.get(row.image)?.checkedAt
  const up = ['running', 'healthy', 'unhealthy', 'starting', 'restarting', 'paused'].includes(
    row.state,
  )
  const canAct = row.managed && !row.isSelf
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={`Actions for ${row.name}`}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {row.managed && (
          <>
            <DropdownMenuItem
              onSelect={() =>
                void navigate({
                  to: '/stacks/$name',
                  params: { name: row.stack },
                  search: { tab: 'logs', service: row.service },
                })
              }
            >
              <ScrollText className="size-4" /> Logs
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!up}
              onSelect={() =>
                void navigate({
                  to: '/stacks/$name',
                  params: { name: row.stack },
                  search: { tab: 'terminal', container: row.id },
                })
              }
            >
              <SquareTerminal className="size-4" /> Shell
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {up ? (
          <>
            <DropdownMenuItem disabled={!canAct} onSelect={() => serviceAction(row, 'restart')}>
              <RotateCw className="size-4" /> Restart
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canAct} onSelect={() => serviceAction(row, 'stop')}>
              <Square className="size-4" /> Stop
            </DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem disabled={!canAct} onSelect={() => serviceAction(row, 'start')}>
            <Play className="size-4" /> Start
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void checkImageNow(row.image, checkedAt)}>
          <Telescope className="size-4" /> Check for updates
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ContainersPage() {
  const search = useSearch({ strict: false }) as ContainersSearch
  const navigate = useNavigate()
  const { data: stacks, isLoading } = useStacks()
  const setSearch = (patch: Partial<ContainersSearch>) =>
    void navigate({
      to: '/',
      search: (prev: ContainersSearch) => clean({ ...prev, ...patch }),
      replace: true,
    })

  const [view, setView] = useViewMode('stacky.view.containers', 'table', search.view, () =>
    setSearch({ view: undefined }),
  )
  // phones always get cards; on wider screens they become a grid
  const cardGrid = view === 'cards' && 'md:grid md:grid-cols-2 md:gap-3 md:space-y-0 xl:grid-cols-3'
  const { byRef, byStack: appsByStack, data: updates } = useUpdates()
  const [updateTarget, setUpdateTarget] = useState<UpdateTarget>()
  const columns = useMemo(
    () =>
      makeColumns(byRef, (row, update) =>
        setUpdateTarget({ update, stack: row.stack, service: row.service, managed: row.managed }),
      ),
    [byRef],
  )
  const allRows = useMemo(() => buildRows(stacks ?? []), [stacks])
  const updateCount = allRows.filter((r) => isActionable(byRef.get(r.image))).length
  const updatePlan = useMemo(() => planUpdates(allRows, byRef), [allRows, byRef])
  const [updateAllMode, setUpdateAllMode] = useState<UpdateAllMode>()
  const status = search.status ?? 'all'
  const q = (search.q ?? '').trim().toLowerCase()
  const rows = useMemo(
    () =>
      allRows.filter(
        (r) =>
          (!search.stack || r.stack === search.stack) &&
          (status === 'updates'
            ? isActionable(byRef.get(r.image))
            : matchesStatus(r.state, status)) &&
          (!q || [r.name, r.service, r.stack, r.image].some((v) => v.toLowerCase().includes(q))),
      ),
    [allRows, search.stack, status, q, byRef],
  )

  const sorting: SortingState = search.sort
    ? [{ id: search.sort.replace(/^-/, ''), desc: search.sort.startsWith('-') }]
    : [{ id: 'stack', desc: false }]
  const size = search.size ?? 25
  const grouped = search.group !== false

  const table = useReactTable({
    data: rows,
    columns,
    state: {
      sorting,
      pagination: {
        pageIndex: search.page ?? 0,
        pageSize: grouped || size === 0 ? Math.max(rows.length, 1) : size,
      },
    },
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      const s = next[0]
      setSearch({ sort: s ? `${s.desc ? '-' : ''}${s.id}` : undefined, page: undefined })
    },
    onPaginationChange: (updater) => {
      const next =
        typeof updater === 'function'
          ? updater({ pageIndex: search.page ?? 0, pageSize: size })
          : updater
      setSearch({ page: next.pageIndex || undefined })
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getRowId: (r) => r.id,
  })

  const stackNames = useMemo(() => [...new Set(allRows.map((r) => r.stack))].sort(), [allRows])
  const visible = table.getRowModel().rows.map((r) => r.original)
  const byStack = useMemo(() => {
    const map = new Map<string, ContainerRow[]>()
    for (const r of visible) map.set(r.stack, [...(map.get(r.stack) ?? []), r])
    return map
  }, [visible])
  const stackByName = new Map((stacks ?? []).map((s) => [`${s.managed}:${s.name}`, s]))

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Containers</h1>
          <p className="text-muted-foreground text-sm">
            {plural(allRows.length, 'container')} across {plural(stackNames.length, 'stack')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CheckUpdatesButton
            checking={!!updates?.checking}
            lastCheckAt={updates?.lastCheckAt}
            count={updateCount}
            onShow={() => setSearch({ status: 'updates', page: undefined })}
            canUpdateAll={updatePlan.steps.length > 0}
            onUpdateAll={setUpdateAllMode}
          />
          <Button size="sm" asChild>
            <Link to="/new">New stack</Link>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
          <Input
            value={search.q ?? ''}
            onChange={(e) => setSearch({ q: e.target.value || undefined, page: undefined })}
            placeholder="Search containers, images, stacks"
            aria-label="Search containers"
            className="pl-8"
          />
        </div>
        <Select
          value={search.stack ?? '__all'}
          onValueChange={(v) =>
            setSearch({ stack: v === '__all' ? undefined : v, page: undefined })
          }
        >
          <SelectTrigger className="w-40" aria-label="Filter by stack">
            <SelectValue placeholder="All stacks" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all">All stacks</SelectItem>
            {stackNames.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status}
          onValueChange={(v) =>
            setSearch({ status: v === 'all' ? undefined : (v as StatusFilter), page: undefined })
          }
        >
          <SelectTrigger className="w-44" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            <SelectItem value="running">Running</SelectItem>
            <SelectItem value="problems">Problems</SelectItem>
            <SelectItem value="stopped">Stopped</SelectItem>
            <SelectItem value="updates">Updates available</SelectItem>
          </SelectContent>
        </Select>
        <div className="ml-auto flex items-center gap-2">
          <ViewToggle value={view} onChange={setView} className="mr-2" />
          <Switch
            id="group-by-stack"
            checked={grouped}
            onCheckedChange={(v) => setSearch({ group: v ? undefined : false, page: undefined })}
          />
          <Label htmlFor="group-by-stack" className="text-sm font-normal">
            Group by stack
          </Label>
        </div>
      </div>

      {/* desktop table */}
      <div
        className={cn(
          'bg-card hidden overflow-hidden rounded-xl border',
          view === 'table' && 'md:block',
        )}
      >
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((h) => {
                  const sorted = h.column.getIsSorted()
                  return (
                    <TableHead
                      key={h.id}
                      className={cn('h-10', h.column.columnDef.meta?.className)}
                    >
                      {h.column.getCanSort() ? (
                        <button
                          type="button"
                          className="hover:text-foreground inline-flex items-center gap-1"
                          onClick={h.column.getToggleSortingHandler()}
                        >
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {sorted === 'asc' && <ArrowUp className="size-3" />}
                          {sorted === 'desc' && <ArrowDown className="size-3" />}
                        </button>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading &&
              Array.from({ length: 4 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={COLUMN_COUNT}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {!isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={COLUMN_COUNT}
                  className="text-muted-foreground h-24 text-center"
                >
                  {allRows.length === 0
                    ? 'No containers yet. Deploy a stack to see it here.'
                    : 'No containers match the filters.'}
                </TableCell>
              </TableRow>
            )}
            {grouped
              ? [...byStack].map(([name, list]) => {
                  const stack = stackByName.get(`${list[0]!.managed}:${name}`)
                  return (
                    <GroupRows
                      key={name}
                      stack={stack}
                      name={name}
                      count={list.length}
                      hasUpdate={!!stack && stackHasUpdate(stack, byRef, appsByStack)}
                    >
                      {table
                        .getRowModel()
                        .rows.filter((r) => r.original.stack === name)
                        .map((r) => (
                          <TableRow
                            key={r.id}
                            className="cursor-pointer"
                            onClick={(e) => openFromClick(e, sheetTarget(r.original))}
                          >
                            {r.getVisibleCells().map((cell) => (
                              <TableCell
                                key={cell.id}
                                className={cn(
                                  cell.column.id === 'container' && 'pl-8',
                                  cell.column.columnDef.meta?.className,
                                )}
                              >
                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                    </GroupRows>
                  )
                })
              : table.getRowModel().rows.map((r) => (
                  <TableRow
                    key={r.id}
                    className="cursor-pointer"
                    onClick={(e) => openFromClick(e, sheetTarget(r.original))}
                  >
                    {r.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className={cell.column.columnDef.meta?.className}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </div>

      <UpdateDialog target={updateTarget} onClose={() => setUpdateTarget(undefined)} />
      <UpdateAllDialog
        plan={updatePlan}
        mode={updateAllMode}
        onClose={() => setUpdateAllMode(undefined)}
      />

      {/* cards: always on phones, and on wider screens in card view */}
      <div
        className={cn('space-y-2', view === 'table' ? 'md:hidden' : 'md:space-y-4')}
        data-testid="container-cards"
      >
        {grouped
          ? [...byStack].map(([name, list]) => {
              const stack = stackByName.get(`${list[0]!.managed}:${name}`)
              return (
                <section key={name} aria-label={name} className="space-y-2">
                  <div
                    className="flex items-center gap-2 px-1 pt-2 text-sm"
                    data-testid="container-group"
                  >
                    {stack?.managed ? (
                      <Link
                        to="/stacks/$name"
                        params={{ name }}
                        className="truncate font-semibold hover:underline"
                      >
                        {name}
                      </Link>
                    ) : (
                      <span className="truncate font-semibold">{name}</span>
                    )}
                    {stack && stackHasUpdate(stack, byRef, appsByStack) && <UpdateAvailableIcon />}
                    {stack && <StackStatusBadge status={stack.status} />}
                    <span className="text-muted-foreground text-xs">
                      {plural(list.length, 'container')}
                    </span>
                  </div>
                  <div className={cn('space-y-2', cardGrid)}>
                    {list.map((r) => (
                      <ContainerCard
                        key={r.id}
                        row={r}
                        update={byRef.get(r.image)}
                        onUpdate={setUpdateTarget}
                      />
                    ))}
                  </div>
                </section>
              )
            })
          : visible.length > 0 && (
              <div className={cn('space-y-2', cardGrid)}>
                {visible.map((r) => (
                  <ContainerCard
                    key={r.id}
                    row={r}
                    update={byRef.get(r.image)}
                    onUpdate={setUpdateTarget}
                  />
                ))}
              </div>
            )}
        {!isLoading && rows.length === 0 && (
          <p className="text-muted-foreground py-8 text-center text-sm">No containers to show.</p>
        )}
      </div>

      {/* pagination only once there is more than the smallest page */}
      {!grouped && rows.length > PAGE_SIZES[0]! && (
        <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Rows per page</span>
            <Select
              value={String(size)}
              onValueChange={(v) =>
                setSearch({ size: Number(v) === 25 ? undefined : Number(v), page: undefined })
              }
            >
              <SelectTrigger className="h-8 w-20" aria-label="Rows per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZES.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n === 0 ? 'All' : n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <span className="text-muted-foreground tabular-nums">
            {pageRange(
              table.getState().pagination.pageIndex,
              table.getState().pagination.pageSize,
              rows.length,
            )}
          </span>
          <div className="flex items-center gap-1">
            <PageButton
              label="First page"
              onClick={() => table.firstPage()}
              disabled={!table.getCanPreviousPage()}
              icon={ChevronsLeft}
            />
            <PageButton
              label="Previous page"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              icon={ChevronLeft}
            />
            <PageButton
              label="Next page"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              icon={ChevronRight}
            />
            <PageButton
              label="Last page"
              onClick={() => table.lastPage()}
              disabled={!table.getCanNextPage()}
              icon={ChevronsRight}
            />
          </div>
        </div>
      )}
    </div>
  )
}

function CheckUpdatesButton({
  checking,
  lastCheckAt,
  count,
  onShow,
  canUpdateAll,
  onUpdateAll,
}: {
  checking: boolean
  lastCheckAt?: number
  count: number
  onShow: () => void
  canUpdateAll: boolean
  onUpdateAll: (mode: UpdateAllMode) => void
}) {
  const check = () => checkForUpdates().catch((err: Error) => toast.error(err.message))
  return (
    <div className="flex flex-wrap items-center gap-2">
      {count > 0 && (
        <Button variant="secondary" size="sm" onClick={onShow}>
          <ArrowUpCircle className="text-primary" /> {count} update{count === 1 ? '' : 's'}
        </Button>
      )}
      {canUpdateAll && (
        <div className="flex">
          <Button
            variant="outline"
            size="sm"
            className="rounded-r-none"
            onClick={() => onUpdateAll('deploy')}
          >
            <ArrowUpCircle /> Update all
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="rounded-l-none border-l-0 px-2"
                aria-label="Update all options"
              >
                <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onUpdateAll('pull')}>
                <ArrowDownToLine className="size-4" /> Pull all updates
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      <Button
        variant="outline"
        size="sm"
        onClick={check}
        disabled={checking}
        title={lastCheckAt ? `Last checked ${formatRelative(lastCheckAt)}` : 'Not checked yet'}
      >
        <RefreshCw className={cn(checking && 'animate-spin')} />
        {checking ? (
          'Checking…'
        ) : (
          <>
            Check<span className="hidden sm:inline"> for updates</span>
          </>
        )}
      </Button>
    </div>
  )
}

/** One container as a card: on phones, and in card view on wider screens. */
function ContainerCard({
  row: r,
  update,
  onUpdate,
}: {
  row: ContainerRow
  update?: ImageUpdate
  onUpdate: (target: UpdateTarget) => void
}) {
  return (
    <div
      className="bg-card flex cursor-pointer items-center gap-3 rounded-lg border p-3"
      onClick={(e) => openFromClick(e, sheetTarget(r))}
    >
      <AppIcon icon={r.icon} name={r.service} className="size-8" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="truncate text-left font-medium"
            onClick={() => serviceSheetStore.open(sheetTarget(r))}
          >
            {r.name}
          </button>
          {isActionable(update) && <UpdateAvailableIcon />}
        </div>
        <div className="text-muted-foreground mt-0.5 flex items-center gap-1.5 text-xs">
          <RegistryIcon registry={r.registry} className="size-3" />
          {/* the only way from a phone card to the stack page */}
          {r.managed ? (
            <Link
              to="/stacks/$name"
              params={{ name: r.stack }}
              className="hover:text-foreground truncate underline-offset-2 hover:underline"
            >
              {r.stack}
            </Link>
          ) : (
            <span className="truncate">{r.stack}</span>
          )}
          <span>·</span>
          <TagChip
            tag={r.tag}
            href={releaseLink(r.image, r.linkTemplate, update)}
            className="font-mono"
          />
        </div>
      </div>
      <div className="flex flex-col items-end gap-1">
        <ServiceStateBadge state={r.state} />
        <UpdateBadge
          update={update}
          onClick={() =>
            update && onUpdate({ update, stack: r.stack, service: r.service, managed: r.managed })
          }
        />
        <CheckedAt update={update} />
      </div>
      <RowActions row={r} />
    </div>
  )
}

function GroupRows({
  stack,
  name,
  count,
  hasUpdate,
  children,
}: {
  stack?: StackSummary
  name: string
  count: number
  hasUpdate: boolean
  children: React.ReactNode
}) {
  return (
    <>
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableCell colSpan={COLUMN_COUNT} className="py-2">
          <div className="flex items-center gap-3">
            {stack?.managed ? (
              <Link to="/stacks/$name" params={{ name }} className="font-semibold hover:underline">
                {name}
              </Link>
            ) : (
              <span className="font-semibold">{name}</span>
            )}
            {hasUpdate && <UpdateAvailableIcon />}
            {stack && <StackStatusBadge status={stack.status} />}
            <span className="text-muted-foreground text-xs">
              {count} container{count === 1 ? '' : 's'}
            </span>
          </div>
        </TableCell>
      </TableRow>
      {children}
    </>
  )
}

function PageButton({
  label,
  onClick,
  disabled,
  icon: Icon,
}: {
  label: string
  onClick: () => void
  disabled: boolean
  icon: typeof ChevronLeft
}) {
  return (
    <Button
      variant="outline"
      size="icon"
      className={cn('size-8')}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
    >
      <Icon className="size-4" />
    </Button>
  )
}

function pageRange(index: number, size: number, total: number) {
  const start = index * size + 1
  const end = Math.min(total, (index + 1) * size)
  return `${start}–${end} of ${total}`
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function clean(search: ContainersSearch): ContainersSearch {
  return Object.fromEntries(
    Object.entries(search).filter(([, v]) => v !== undefined && v !== ''),
  ) as ContainersSearch
}
