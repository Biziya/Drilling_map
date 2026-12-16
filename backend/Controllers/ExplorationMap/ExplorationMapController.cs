using Backend.Models.ExplorationMap;
using Backend.Repositories.ExplorationMap;
using Backend.Services;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers.ExplorationMap;

[ApiController]
[Backend.Access.RequirePermission("data.read")]
[Route("api/exploration-map")]
[Tags("ExplorationMap")]
public sealed class ExplorationMapController(
    ExplorationMapRepository repository,
    QueryCache cache) : ControllerBase
{
    /// <param name="refresh">True skips the cached copy and reloads from the database.</param>
    /// <param name="cancellationToken">Cancels the request.</param>
    [HttpGet]
    [ProducesResponseType(
        typeof(IReadOnlyList<ExplorationMapDto>),
        StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<ExplorationMapDto>>> GetAll(
        [FromQuery] bool refresh,
        CancellationToken cancellationToken)
    {
        var drillholes = await cache.GetAsync(
            "map:exploration", refresh, repository.GetAllAsync, cancellationToken);

        return Ok(drillholes);
    }
}
