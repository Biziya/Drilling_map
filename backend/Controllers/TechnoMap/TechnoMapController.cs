using Backend.Models.TechnoMap;
using Backend.Repositories.TechnoMap;
using Backend.Services;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers.TechnoMap;

[ApiController]
[Backend.Access.RequirePermission("data.read")]
[Route("api/techno-map")]
[Tags("TechnoMap")]
public sealed class TechnoMapController(
    TechnoMapRepository repository,
    QueryCache cache) : ControllerBase
{
    /// <param name="refresh">True skips the cached copy and reloads from the database.</param>
    /// <param name="cancellationToken">Cancels the request.</param>
    [HttpGet]
    [ProducesResponseType(
        typeof(IReadOnlyList<TechnoMapDto>),
        StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<TechnoMapDto>>> GetAll(
        [FromQuery] bool refresh,
        CancellationToken cancellationToken)
    {
        var drillholes = await cache.GetAsync(
            "map:techno", refresh, repository.GetAllAsync, cancellationToken);

        return Ok(drillholes);
    }
}
